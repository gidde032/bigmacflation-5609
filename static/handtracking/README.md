# Hand tracking assets

The model is Google's MediaPipe Hand Landmarker float16 model, version 1:

<https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task>

SHA-256: `fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1`

The model is checked in so production builds need no model download. Runtime
code uses the exact `@mediapipe/tasks-vision` version in `package.json` and
`package-lock.json` (1.3.0). `scripts/prepare_handtracking.mjs` verifies the model
hash and copies the module WASM loader/binary and the package's Apache 2.0
LICENSE/NOTICE into this directory before dev/build. Generated copies are
ignored by Git but included in the GitHub Pages artifact.

MediaPipe: <https://github.com/google-ai-edge/mediapipe>

Only an explicit camera activation loads these assets. Inference runs in the
browser; camera frames and landmarks are not uploaded, recorded, or persisted.
