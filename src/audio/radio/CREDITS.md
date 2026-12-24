# Team radio audio

These are synthetic readings of the game's English dialogue. The game ships
the rendered audio and its byte index only. No model weights, voice embeddings,
third-party race broadcasts or recordings of real drivers are included.

| Role | Kokoro v1.0 voice | Language | Synthesis speed |
|---|---|---|---|
| Race engineer | bm_george | British English | 1.08 |
| Driver | am_michael | American English | 1.17 |

The [Kokoro-82M model by hexgrad](https://huggingface.co/hexgrad/Kokoro-82M)
and the [ONNX conversion](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX)
are listed under the [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0).
Both presets appear in the [official voice list](https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md).

Generated locally with kokoro-js using the quantized ONNX model. The lines
were trimmed, band limited to 170–4800 Hz, compressed, peak limited and
encoded as independent mono MP3 streams at 24 kHz and 40 kbps.

In `voices.json`, each key consists of the role, a colon and the exact
displayed line. The two numbers are byte offset and byte length in
`voices.bin`. Replace the index and bank together when updating clips.
