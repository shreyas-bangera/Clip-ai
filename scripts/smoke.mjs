import assert from 'node:assert/strict';
import { execFile as run } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtempSync, rmSync, statSync, writeFileSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { alignScript, renderArgs, speechSpans, subtitleFile } from '../src/services/video/render.ts';
import { snapWindow } from '../src/services/ai/windows.ts';

const scratch = mkdtempSync(join(tmpdir(), 'clipai-smoke-'));
const execFile = promisify(run);
const ffmpeg = args => execFile('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args]);
const probe = async path => JSON.parse((await execFile('ffprobe', [
  '-v', 'error', '-show_streams', '-show_format', '-of', 'json', path,
], { encoding: 'utf8' })).stdout);

const dialogue = [
  'The key was in the coat. I left the coat in the taxi. Call the driver before the rain starts. Wait, he is standing outside.',
  'I read the letter. You moved away so I would take the job. I wish you had told me. I would have gone with you.',
  'Listen to the voicemail. That is the clock at the old station. If we leave now we can still catch the last train.',
  'Dont sign the contract. I found a second set of books. We can tell the board together. They are already on their way up.',
  'The restaurant has been empty for a year. I kept your table by the window. Come in, the soup is still warm.',
];
const colors = ['0x625080', '0x4b5a78', '0x6c4e55', '0x355f54', '0x675d45'];

try {
  const parts = [];
  for (const [i, text] of dialogue.entries()) {
    const out = join(scratch, 'scene' + i + '.mp4');
    const words = join(scratch, 'scene' + i + '.txt');
    writeFileSync(words, text);
    await ffmpeg(['-f', 'lavfi', '-i', 'color=' + colors[i] + ':s=480x270:r=12:d=120',
      '-f', 'lavfi', '-i', 'flite=textfile=' + words + ':voice=slt',
      '-vf', 'drawbox=x=28:y=40:w=424:h=190:color=white@0.15:t=3',
      '-af', 'apad', '-t', '120', '-c:v', 'libx264', '-preset', 'ultrafast', '-threads', '2', '-c:a', 'aac', out]);
    parts.push(out);
  }
  const concat = join(scratch, 'concat.txt');
  writeFileSync(concat, parts.map(path => "file '" + path + "'").join('\n'));
  const source = join(scratch, 'Episode_sample.mp4');
  await ffmpeg(['-f', 'concat', '-safe', '0', '-i', concat, '-c', 'copy', source]);
  const samples = process.argv.slice(2);
  if (samples[0] === '--fixture') {
    const destination = resolve(samples[1] || 'Episode_sample.mp4');
    copyFileSync(source, destination);
    console.log('Wrote fixture to ' + destination);
  } else {
    assert.ok(Number((await probe(source)).format.duration) >= 600);
    for (const [i, seconds] of [480, 120].entries()) {
      const path = join(scratch, 'speech' + i + '.wav');
      await ffmpeg(['-ss', String(i * 480), '-i', source, '-t', String(seconds), '-vn', '-ac', '1', '-ar', '16000', path]);
      const [audio] = (await probe(path)).streams;
      assert.equal(audio.sample_rate, '16000');
      assert.equal(audio.channels, 1);
      assert.ok(statSync(path).size < 25 * 1024 ** 2);
    }

    // Boundary snapping: never start mid-line, never end mid-sentence, and stay within the allowed length.
    const lines = [{start: 10, end: 14, text: 'a'}, {start: 14.1, end: 18, text: 'b'}, {start: 20, end: 26, text: 'c'}, {start: 54, end: 58.5, text: 'd'}];
    const options = {length: 45, recap: false};
    const snapped = snapWindow({start: 12, end: 57}, lines, [9.6], 600, options);
    assert.ok(Math.abs(snapped.start - 9.75) < 0.3, 'starts at the pause before the line: ' + snapped.start);
    assert.ok(!lines.some(line => line.start < snapped.end - 0.2 && line.end > snapped.end + 0.1), 'ends between lines: ' + snapped.end);
    assert.ok(snapped.end - snapped.start >= 42 && snapped.end - snapped.start <= 48);
    assert.ok(snapWindow({start: 0, end: 30}, lines, [], 600, {length: 30}).end - 0 >= 30, 'never shorter than 30 seconds');

    const line = 'A single letter changes everything. She read it twice, and then she ran.';
    const voice = join(scratch, 'narration.wav');
    await ffmpeg(['-f', 'lavfi', '-i', 'flite=text=' + line.replace(/,/g, '') + ':voice=slt', voice]);
    const voiceLength = Number((await probe(voice)).format.duration);
    const { stderr: silences } = await execFile('ffmpeg', ['-hide_banner', '-nostats', '-i', voice, '-af', 'silencedetect=n=-35dB:d=0.15', '-f', 'null', '-']);
    const aligned = alignScript(line, speechSpans(silences, voiceLength), voiceLength);
    assert.equal(aligned.map(word => word.text).join(' '), line, 'captions use the exact script');
    assert.ok(aligned.every((word, i) => word.end > word.start && (i === 0 || word.start >= aligned[i - 1].start)), 'word times are ordered');
    assert.ok(aligned[aligned.length - 1].end <= voiceLength + 0.01);
    const shifted = aligned.map(word => ({...word, start: word.start + 1, end: word.end + 1}));
    const clips = [
      {duration: 30, look: 'Clean', framing: undefined, voice: true},
      {duration: 45, look: 'Romantic', framing: 'Center crop', voice: true, faceCenter: 0.72},
      {duration: 60, look: 'Funny', framing: 'Fit with blur', voice: true},
      {duration: 30, look: 'Dramatic', framing: undefined, voice: false},
      {duration: 30, look: 'Romantic', framing: undefined, voice: true, mute: true, quality: 'High'},
    ];
    for (const [i, clip] of clips.entries()) {
      const { duration } = clip;
      const captions = join(scratch, 'captions' + i + '.ass');
      writeFileSync(captions, subtitleFile(shifted, 'Karaoke', 'Lower', duration, 'DejaVu Sans', i ? 'He was NOT supposed to hear that' : undefined, clip.look));
      const target = join(scratch, 'ClipAI_episode_Clip0' + (i + 1) + '.mp4');
      const started = Date.now();
      await ffmpeg(renderArgs({ source, target, from: i * 120, duration, hasAudio: true, voice: clip.voice ? voice : undefined, voiceSpeed: 1,
        faceCenter: clip.faceCenter, framing: clip.framing, captions, quality: clip.quality ?? 'Fast', look: clip.look, muteOriginalAudio: clip.mute }));
      const seconds = (Date.now() - started) / 1000;
      const { streams: [video, audio], format } = await probe(target);
      assert.equal(video.codec_name, 'h264');
      assert.equal(video.width, 1080);
      assert.equal(video.height, 1920);
      assert.equal(video.r_frame_rate, '30/1');
      assert.equal(audio.codec_name, 'aac');
      assert.equal(audio.sample_rate, '48000');
      assert.ok(Math.abs(Number(format.duration) - duration) < 0.05);
      const thumb = join(scratch, 'thumbnail-' + i + '.jpg');
      await ffmpeg(['-ss', String(duration / 2), '-i', target, '-frames:v', '1', thumb]);
      assert.deepEqual((await probe(thumb)).streams.map(stream => [stream.width, stream.height]), [[1080, 1920]]);
      if (i === 0) {
        const { stdout: pixels } = await execFile('ffmpeg', ['-v', 'error', '-ss', '2', '-i', target, '-vf', 'crop=1080:200:0:1400,format=rgb24',
          '-frames:v', '1', '-f', 'rawvideo', '-'], { maxBuffer: 1_000_000, encoding: 'buffer' });
        let yellow = 0;
        for (let pixel = 0; pixel < pixels.length; pixel += 3) {
          if (pixels[pixel] > 200 && pixels[pixel + 1] > 155 && pixels[pixel + 2] < 120) yellow++;
        }
        assert.ok(yellow > 100, 'Karaoke highlight must appear in the rendered pixels.');
      }
      const { stderr: loudness } = await execFile('ffmpeg', ['-hide_banner', '-nostats', '-i', target, '-map', '0:a', '-af', 'ebur128', '-f', 'null', '-']);
      const lufs = Number(loudness.match(/I:\s+(-?[\d.]+) LUFS/g)?.pop()?.match(/-?[\d.]+/)?.[0]);
      assert.ok(lufs > -18 && lufs < -11, 'mastered near -14 LUFS, got ' + lufs);
      console.log('Verified 1080×1920 H.264 / AAC clip ' + (i + 1) + ' (' + duration + ' s, ' + clip.look + ', ' + (clip.framing ?? 'Center crop') +
        ', ' + lufs.toFixed(1) + ' LUFS, rendered in ' + seconds.toFixed(1) + ' s)');
    }
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
