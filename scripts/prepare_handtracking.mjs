// Copy runtime assets from the locked npm package, without build-time network access.
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const source = resolve(root, 'node_modules/@mediapipe/tasks-vision');
const destination = resolve(root, 'static/handtracking');
const expected = 'fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1';
const hash = createHash('sha256').update(readFileSync(resolve(destination, 'hand_landmarker.task'))).digest('hex');
if (hash !== expected) throw new Error('The checked-in hand model does not match its pinned SHA-256.');
mkdirSync(resolve(destination, 'wasm'), { recursive: true });
for (const file of ['vision_wasm_module_internal.js', 'vision_wasm_module_internal.wasm']) {
	copyFileSync(resolve(source, 'wasm', file), resolve(destination, 'wasm', file));
}
for (const file of ['LICENSE', 'NOTICE']) copyFileSync(resolve(source, file), resolve(destination, file));
