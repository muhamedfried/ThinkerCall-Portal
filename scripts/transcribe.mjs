import { spawn } from 'node:child_process';
import { pipeline, env } from '@huggingface/transformers';

// Started by lib/audio.ts in its own process: node scripts/transcribe.mjs <audio file> <ffmpeg>
const [file, ffmpeg] = process.argv.slice(2);
const model = process.env.WHISPER_MODEL || 'onnx-community/whisper-base.en_timestamped';
env.cacheDir = process.env.MODEL_DIR || '.data/models';

function decode() {
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpeg, ['-v', 'error', '-i', file, '-ac', '1', '-ar', '16000', '-f', 'f32le', '-'], { stdio: ['ignore', 'pipe', 'inherit'] });
    const out = [];
    p.stdout.on('data', (d) => out.push(d));
    p.on('error', reject);
    p.on('close', (c) => {
      if (c) return reject(new Error('Could not read the audio.'));
      const b = Buffer.concat(out);
      resolve(new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.length - (b.length % 4)))));
    });
  });
}

try {
  const audio = await decode();
  const asr = await pipeline('automatic-speech-recognition', model, { dtype: 'q8' });
  const out = await asr(audio, { return_timestamps: 'word', chunk_length_s: 30, stride_length_s: 5 });
  const words = (out.chunks || []).map((c) => {
    const s = c.timestamp[0] ?? 0;
    return { t: c.text.trim(), s, e: Math.max(c.timestamp[1] ?? s + 0.6, s + 0.1) };
  }).filter((w) => w.t);
  process.send({ words }, () => process.exit(0));
} catch (e) {
  process.send({ error: `Transcription failed: ${e.message}` }, () => process.exit(1));
}
