import assert from 'node:assert/strict';
import { execFile as run } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtempSync, rmSync, statSync, writeFileSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { renderArgs, subtitleFile, timedWords } from '../src/services/video/render.ts';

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

    const line = 'A single letter changes everything.';
    const voice = join(scratch, 'narration.wav');
    await ffmpeg(['-f', 'lavfi', '-i', 'flite=text=' + line + ':voice=slt', voice]);
    const captions = join(scratch, 'captions.ass');
    writeFileSync(captions, subtitleFile(timedWords([{ start: 1, end: 3, text: line }]), 'Karaoke', 'Lower', 30));
    const videoLengths = [30, 45, 60, 30, 30];
    for (const [i, duration] of videoLengths.entries()) {
      const target = join(scratch, 'ClipAI_episode_Clip0' + (i + 1) + '.mp4');
      await ffmpeg(renderArgs({ source, target, from: i * 120, duration, hasAudio: true, voice: i === 3 ? undefined : voice, voiceSpeed: 1, faceCenter: i === 1 ? 0.72 : undefined, captions, quality: 'Fast' }));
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
      console.log('Verified 1080×1920 H.264 / AAC clip ' + (i + 1) + ' (' + duration + ' seconds)');
    }
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
