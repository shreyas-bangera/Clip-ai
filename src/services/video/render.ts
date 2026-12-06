import type { Caption, Options } from '../../types';

export function narrationSpeed(voiceSeconds: number, clipSeconds: number) {
  return Math.max(0.84, voiceSeconds / Math.max(0.1, clipSeconds - 0.4));
}

export function tempo(speed: number): string {
  if (speed <= 2) return 'atempo=' + speed.toFixed(5);
  return 'atempo=2,' + tempo(speed / 2);
}

export function renderArgs(input: {
  source: string; target: string; from: number; duration: number; hasAudio: boolean; audioTrack?: number; muteOriginalAudio?: boolean; framing?: Options['framing'];
  faceCenter?: number; voice?: string; voiceSpeed: number; captions?: string; fonts?: string; quality: Options['quality'];
}) {
  const { source, target, from, duration, voice, voiceSpeed, captions, fonts, hasAudio, quality, faceCenter } = input;
  const includeOriginal = hasAudio && !input.muteOriginalAudio;
  const endFade = (duration - 0.5).toFixed(3);
  const crop = faceCenter == null ? '' :
    "crop=w='min(iw,trunc(ih*0.7)*2)':h=ih:x='max(0,min(iw-ow,iw*" + faceCenter.toFixed(4) + "-ow/2))',";
  const normalized = '[0:V:0]fps=30,scale=trunc(iw*sar/2)*2:ih,setsar=1';
  const filter = input.framing === 'Center crop' ? [
    normalized + ',scale=1080:1920:force_original_aspect_ratio=increase:force_divisible_by=2,crop=1080:1920[framed]',
  ] : [
    normalized + ',split=2[background][foreground]',
    '[background]scale=216:384:force_original_aspect_ratio=increase:force_divisible_by=2,crop=216:384,boxblur=12:2,scale=1080:1920[blur]',
    '[foreground]' + crop + 'scale=1080:1920:force_original_aspect_ratio=decrease:force_divisible_by=2[subject]',
    '[blur][subject]overlay=(W-w)/2:(H-h)/2[framed]',
  ];
  filter.push('[framed]setsar=1' +
    (captions ? ",ass=filename='" + captions + "'" + (fonts ? ":fontsdir='" + fonts + "'" : '') : '') +
    ',fade=t=in:d=0.5,fade=t=out:st=' + endFade + ':d=0.5[v]');

  if (voice) {
    filter.push('[1:a:0]' + tempo(voiceSpeed) + ',aformat=channel_layouts=stereo,apad[narration]');
    if (includeOriginal) {
      filter.push('[0:a:' + (input.audioTrack ?? 0) + ']volume=0.3,aformat=channel_layouts=stereo[original]',
        '[narration][original]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95:level=0[a]');
    }
  } else if (includeOriginal) {
    filter.push('[0:a:' + (input.audioTrack ?? 0) + ']afade=t=in:d=0.5,afade=t=out:st=' + endFade + ':d=0.5[a]');
  }

  const bitrate = { High: '8000k', Medium: '3000k', Fast: '2200k' }[quality];
  return [
    '-y', '-hide_banner', '-filter_complex_threads', '2', '-ss', String(from), '-i', source,
    ...(voice ? ['-i', voice] : []),
    '-filter_complex', filter.join(';'), '-map', '[v]',
    ...(voice ? ['-map', includeOriginal ? '[a]' : '[narration]'] : includeOriginal ? ['-map', '[a]'] : []),
    '-t', String(duration), '-c:v', 'libx264', '-preset', quality === 'Fast' ? 'ultrafast' : 'veryfast',
    '-threads', '3', '-pix_fmt', 'yuv420p', '-crf', quality === 'High' ? '18' : '23', '-maxrate', bitrate,
    '-bufsize', bitrate, '-c:a', 'aac', '-b:a', '128k', '-ar', '48000', '-movflags', '+faststart', target,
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

function wordGroups(words: Caption[]): Caption[][] {
  const groups: Caption[][] = [];
  for (const word of words) {
    const group = groups[groups.length - 1];
    if (!group || group.length >= 6 || group.map(w => w.text).join(' ').length + word.text.length > 35 ||
        word.start - group[group.length - 1].end > 0.5 || word.end - group[0].start > 3 ||
        /[.!?]$/.test(group[group.length - 1].text)) groups.push([word]);
    else group.push(word);
  }
  return groups;
}

export function subtitleFile(captions: Caption[], style: Options['subtitleStyle'], position: 'Lower' | 'Middle', duration: number, font = 'DejaVu Sans', hook?: string): string {
  const groups = wordGroups(captions);
  const main = style === 'Yellow' ? '&H0037DFFF' : '&H00FFFFFF';
  const header = [
    '[Script Info]', 'ScriptType: v4.00+', 'PlayResX: 1080', 'PlayResY: 1920', 'WrapStyle: 0', 'ScaledBorderAndShadow: yes',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    'Style: Default,' + font + ',69,' + main + ',&H00FFFFFF,&H000A080B,&H800A080B,-1,0,0,0,100,100,0,0,1,5,2,2,85,85,' + (position === 'Middle' ? '700' : '345') + ',1',
    'Style: Hook,' + font + ',62,&H00FFFFFF,&H00FFFFFF,&H00151228,&HB0151228,-1,0,0,0,100,100,0,0,3,12,0,8,95,95,230,1',
    '[Events]', 'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];
  const line = (from: number, to: number, text: string) =>
    to - from >= 0.015 ? 'Dialogue: 0,' + stamp(from) + ',' + stamp(to) + ',Default,,0,0,0,,' + text : '';
  const events = groups.flatMap((group, index) => {
    const start = group[0].start;
    const next = groups[index + 1]?.[0].start ?? duration;
    const end = Math.min(duration, next, group[group.length - 1].end + 0.24);
    const words = group.map(word => escapeAss(word.text));
    if (style !== 'Karaoke') return [line(start, end, words.join(' '))];
    return group.map((word, active) => line(word.start, Math.min(end, group[active + 1]?.start ?? end),
      words.map((text, i) => i === active ? '{\\c&H0037DFFF&}' + text + '{\\r}' : text).join(' ')));
  });
  const opening = hook?.trim() ? 'Dialogue: 1,' + stamp(0.2) + ',' + stamp(Math.min(duration, 3.6)) +
    ',Hook,,0,0,0,,' + escapeAss(hook.slice(0, 90)) : '';
  return [...header, opening, ...events.filter(Boolean), ''].filter(Boolean).join('\n') + '\n';
}
