import RNFS from 'react-native-fs';
import { root, remove } from './video/device';

export const models = {
  Whisper: {
    file: root + '/whisper-model.bin', size: 147951465,
    url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-base.bin',
    hash: '60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe',
  },
  Qwen: {
    file: root + '/qwen.gguf', size: 1117320736,
    url: 'https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/91cad51170dc346986eccefdc2dd33a9da36ead9/qwen2.5-1.5b-instruct-q4_k_m.gguf',
    hash: '6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e',
  },
};
export async function downloadModel(name: keyof typeof models, status: (text: string) => void) {
  const model = models[name];
  const tmp = model.file + '.download';
  await RNFS.mkdir(root);
  await remove(tmp);
  if ((await RNFS.getFSInfo()).freeSpace < model.size + 100000000) throw new Error('Free more storage before downloading ' + name);
  try {
    const result = await RNFS.downloadFile({ fromUrl: model.url, toFile: tmp, progressInterval: 350,
      progress: p => status('Downloading ' + name + ' · ' + Math.min(100, Math.floor(100 * p.bytesWritten / model.size)) + '%'),
    }).promise;
    status('Verifying ' + name + '…');
    if (result.statusCode !== 200 || result.bytesWritten !== model.size || await RNFS.hash(tmp, 'sha256') !== model.hash)
      throw new Error('Model verification failed. Please download again.');
    await RNFS.moveFile(tmp, model.file);
  } finally { await remove(tmp); }
}
