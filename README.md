# ClipAI for Android

ClipAI takes a video from Android Files or a public download link, selects timestamped scenes, and renders vertical shorts. The default is five 45-second center-cropped clips with a cute English narration, an opening hook, an automatic romantic, funny or dramatic edit, and burned-in karaoke captions. Each short can be previewed, edited, rendered again, saved to **Movies/ClipAI**, or shared through Android.

[Download ClipAI 1.13.0 APK for Android ARM64](https://raw.githubusercontent.com/shreyas-bangera/Clip-ai/35bc40f72285e6c0a4a97e1bcbe285606a969cec/ClipAI-v1.13.0.apk)

## First run

1. Install the APK on an Android phone. It is signed with a development certificate for sideloading. The bundled native libraries use 4 KB page alignment. Compatibility on devices that use a 16 KB page size depends on Android’s compatibility mode.
2. For **Local** processing, download multilingual Whisper and Qwen under **Settings → Offline models**. For local English narration, install RHVoice and download an English voice in it. For a neural voice, install [Marmalade](https://f-droid.org/en/packages/app.marmalade.tts/), download Kokoro and select an English voice there, then choose **Marmalade / Kokoro** in ClipAI’s **Settings → English narration** and save the narration engine. For free natural cloud voices with any provider, choose **Gemini voice** or **Groq voice** and enter a free Google AI Studio or Groq key. The voice engine can be selected independently of the AI provider. Voices are Cute, Warm, Energetic, Deep and Bright.
3. For hosted processing, choose **Groq**, **OpenRouter**, **OpenAI**, or **Gemini** under **Settings → AI connections**, enter that provider’s key, then save. Groq, OpenAI, and Gemini offer model choices for scene selection and English scripts.
4. Hosted processing sends scene data and scripts to the selected provider. With provider transcription enabled, it also sends audio chunks from the selected track. Gemini uses the selected model for audio translation as well as text. Speech synthesis uses a speech model from the selected API. Usage limits, pricing, and model access depend on the provider.
5. Import an episode. Open **Drama & episode** to search the TVmaze catalog or enter the title, season, and episode yourself. Find the episode summary and character names, or add your own notes. Manual notes have no in-app character limit. Long notes are stored in full and relevant excerpts are used in model requests. Gemini can look up missing summaries through Google Search. Scripts use these details with the scene transcript. For multiple audio tracks, select the original or dub you want. ClipAI starts with the file’s default track, or the first track if none is marked. ClipAI translates the selected track into English in 90-second sections. Rapid language switches can affect accuracy.
6. Choose the number and length of shorts. **Story recap** adds 90–179 second clips, an opener on screen, and longer narration that explains the setup, turn, and payoff. All shorts default to a full-frame 9:16 center crop that follows a single visible face when one is detected. Use **9:16 framing** at import or in the editor to choose a center crop or blurred fit. **Edit style** applies a Romantic, Funny, Dramatic or Clean look with matching captions and hook card; **Auto** picks one from each short's moment types. **Script tone** sets the narration personality: Cute, Bestie, Dramatic, Calm, or Auto. Select any combination of moment types, or leave them unselected for a broad search. Turn on **Mute original audio** for narration-only or silent exports. You can also change it when regenerating an existing clip. Use **Rewrite and regenerate narration** in the clip editor to update an existing recap from its saved dialogue and current trim. With narration enabled, the captions follow the English recap. With narration off, captions show the translated scene dialogue. During processing, the project shows progress for each step, elapsed time, an estimate when available, and a preview of the selected scene. Use **Pause processing** on the project screen and **Resume processing** to continue. ClipAI reuses saved transcript chunks, selected scenes, and completed renders. Use **Find specific scenes** to add a separate description for each scene you want. This uses your saved Gemini key and renders one short per reliable transcript match. Once a transcript is saved, **Find new moments** lets you choose another set of moment types, 1–10 shorts, and a length from 30–60 seconds. ClipAI uses the same episode and transcript and keeps your earlier shorts. The finished project records total processing time. Delete a short with the trash icon on its card, a long press, or **Delete short** in the editor. Deleted shorts are never rendered again on resume. Export finished clips to **Movies/ClipAI**.

## Build the APK

Use Node.js 20 or newer, npm, JDK 17, Android SDK platforms 33 and 35, Build-Tools 34.0.0 and 35.0.0, NDK 26.1.10909125, and CMake 3.22.1. Set `ANDROID_HOME` to your SDK directory and allow at least 10 GB of free space for the first build.

```sh
npm ci --ignore-scripts
node scripts/patch-whisper-android.cjs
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

The media test requires Node 22+ plus desktop FFmpeg and FFprobe with libx264, libass and libflite. It generates a ten-minute synthetic video, checks chunked audio extraction, and runs the app's FFmpeg render commands to verify five clips. It renders every edit look and both framings and inspects H.264, 1080 × 1920 at 30 fps, AAC at 48 kHz, loudness, clip durations, thumbnails and rendered karaoke pixels. It also checks caption alignment against synthesized speech and clip boundary snapping. This test uses local synthesized audio and fixed timestamps to verify rendering independently of AI accounts.

For a phone test, copy the fixture to Downloads, install the models and voice, import it, and request three 30-second clips. Check that the three previews play with English narration and visible captions, change a script, regenerate that clip, and export to the Gallery. Repeat with five clips from a real episode to judge how well the AI selected and narrated the scenes.

## Implementation notes

- Local processing uses Whisper.cpp for translation, Qwen via llama.cpp for scene selection and scripts, and RHVoice for narration. Hosted processing uses the selected provider for those stages. Gemini usually ranks the episode in one request. Narration follows the chosen scene from opening to payoff and is paced to its rendered duration. If a generated voice-over comes up short, ClipAI can try a longer transcript-based script before rendering. The optional Gemini frame review sends stills from up to five shortlisted scenes to check visual details. When the transcript has enough dialogue, ClipAI can skip the full video scan. FFmpeg and libass render the video and timed English subtitles on the phone.
- FFmpeg fills a 9:16 canvas with a center crop, or a blurred fill when chosen. If Android detects a consistent single face, the crop moves toward that face. Clip boundaries are snapped to dialogue pauses and scene cuts so shorts never start or end mid-sentence. Scene-cut scanning decodes keyframes only.
- Edit looks use lookup-table colour filters that stay fast on phones. The scene audio ducks under the narrator and returns between lines, and the mix is levelled to about −14 LUFS with a peak limiter. Narration captions are timed from the voice's own pauses using the exact script, so no second transcription pass is needed. High quality adds Lanczos scaling, sharpening and the romantic glow.
- Hosted transcription uploads three 90-second parts at a time. Local Qwen stays loaded between requests during a run and is released afterwards.
- Medium is the default export quality (up to 6 Mbps). High allows up to 12 Mbps, so a 60-second export may exceed 50 MB. Storage Access Framework and MediaStore handle Android 10+ access without broad media permissions.
- Direct HTTPS downloads and eligible public Google Drive links are supported. YouTube watch links require a local copy or a direct file link. Background processing uses an Android foreground service. If Android stops the app, reopen it and resume from the saved checkpoints.
