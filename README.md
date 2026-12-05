# ClipAI for Android

ClipAI takes a video from Android Files or a public download link, selects timestamped scenes, and renders vertical shorts. The default is five 45-second clips with original English narration and burned-in karaoke captions. Each short can be previewed, edited, rendered again, saved to **Movies/ClipAI**, or shared through Android.

[Download ClipAI v1.0.0 for Android](https://raw.githubusercontent.com/shreyas-bangera/Clip-ai/bc87837615e020284b75edc4ee40e836cbbef83a/ClipAI.apk)

## First run

1. Install the APK on an Android phone. It is signed with a development certificate for sideloading. The bundled native libraries use 4 KB page alignment. Compatibility on devices that use a 16 KB page size depends on Android’s compatibility mode.
2. In **Settings → AI connections**, enter an OpenAI API key with billing and access to GPT-4o mini, Whisper, and the Speech API. Tap **Test** and **Save API keys**. Optionally enter an ElevenLabs key for the preferred voice provider or a Google Cloud Text-to-Speech key for an alternate provider.
3. Tap **Import episode → Browse video files** and select an episode. The app supports MP4, MOV, MKV, and WebM containers up to 4 GB and three hours, subject to codec support and available phone storage.
4. Keep **Drama**, **English**, **AI narration**, and **Burned-in subtitles** selected. Tap **Create 5 shorts**. Allow notifications to see rendering progress outside the app. If a connection fails, return to the project and tap **Resume processing**.
5. Tap any finished clip to preview it or edit the script, voice, trim, subtitle style and position. Tap **Export short**, or use the download button on the project to save all clips.

The original and finished videos stay on the phone. AI providers receive audio chunks, a timestamped transcript, a small set of frame samples, and narration scripts. API keys are stored in Android encrypted storage. **Offline transcription** accepts a multilingual Whisper GGML model such as `ggml-base.bin`. Scene selection, translation and narration still require a connection.

## Build the APK

Use Node.js 20 or newer, npm, JDK 17, Android SDK platforms 33 and 35, Build-Tools 34.0.0 and 35.0.0, NDK 26.1.10909125, and CMake 3.22.1. Set `ANDROID_HOME` to your SDK directory and allow at least 10 GB of free space for the first build.

```sh
npm ci --ignore-scripts
bash scripts/setup-ffmpeg.sh
npm run typecheck
cd android
./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a,x86_64
```

The APK is written to `android/app/build/outputs/apk/release/app-release.apk`. To install over USB, enable USB debugging and run `adb install -r android/app/build/outputs/apk/release/app-release.apk` from the project root. For distribution, sign the release with your own protected signing key.

The upstream Arthenica binaries were removed from Maven Central. This build uses Nikhil-Cephei’s compatible full-GPL FFmpeg Kit fork. The setup script pins and verifies the AAR. The fork supplies libx264, libass and FFprobe and publishes its source and license terms. [FFmpeg Kit fork](https://github.com/Nikhil-Cephei/ffmpeg-kit-rn-full-gpl)

## Validation

```sh
npm run typecheck
npm run test:media
npm run test:media -- --fixture /tmp/Episode_sample.mp4
```

The media test requires Node 22+ plus desktop FFmpeg and FFprobe with libx264, libass and libflite. It generates a ten-minute synthetic video, checks chunked audio extraction, and runs the app's FFmpeg render commands to verify five clips. It inspects H.264, 1080 × 1920 at 30 fps, AAC at 48 kHz, clip durations, thumbnails and rendered karaoke pixels. This test uses local synthesized audio and fixed timestamps to verify rendering independently of AI accounts.

For a phone test, copy the fixture to Downloads, set your keys, import it, and request three 30-second clips. Check that the three previews play with English narration and visible captions, change a script, regenerate that clip, and export to the Gallery. Repeat with five clips from a real episode to judge how well the AI selected and narrated the scenes.

## Implementation notes

- OpenAI Whisper transcribes in eight-minute parts, with a local model fallback if one is installed. GPT-4o mini analyzes timestamped sections of long episodes, using sampled frames and detected scene changes. It validates the response and can fall back to selecting candidate windows using dialogue and scene activity.
- ElevenLabs is the preferred voice provider, with Google Cloud Text-to-Speech and then OpenAI as fallbacks. Narration captions use the generated voice's timestamps. With narration disabled, captions translate the original dialogue into the selected output language.
- FFmpeg uses a 9:16 canvas with blurred fill. If Android detects a consistent single face, it reframes toward that face. Otherwise it preserves the source composition.
- Medium is the default export quality to keep file sizes down. High allows up to 8 Mbps, so a 60-second export may exceed 25 MB. Storage Access Framework and MediaStore handle Android 10+ access without broad media permissions.
- Direct HTTPS downloads and eligible public Google Drive links are supported. YouTube watch links require a local copy or a direct file link. Background processing uses an Android foreground service. If Android stops the app, reopen it and resume from the saved checkpoints.
