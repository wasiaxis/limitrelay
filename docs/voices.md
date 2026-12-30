# The voices

## Listen

LimitRelay downloads a voice when you first use its language, and checks it before use. The voices run on your computer; the text and the sound go to no voice service.

| Language | Voice | License |
| --- | --- | --- |
| English, Urdu, Hindi, Spanish, French, Portuguese, Italian, Chinese | [Kokoro 82M](https://huggingface.co/hexgrad/Kokoro-82M) 1.0, one download for all | Apache-2.0 |
| German | [Piper](https://huggingface.co/rhasspy/piper-voices) thorsten | CC0 |
| Dutch | Piper pim | CC0 |
| Polish | Piper gosia | CC0 |
| Russian | Piper dmitri | CC0 |
| Ukrainian | Piper ukrainian_tts | CC0 |
| Persian | Piper amir | CC0 |
| Nepali | Piper chitwan | CC0 |
| Vietnamese | Piper vais1000 | CC BY 4.0 |

Kokoro has 27 voices for English, 8 for Chinese, and 1 to 4 of their own for the others. Four of the clearest English ones speak those too, with an accent. It has no Urdu voice of its own: spoken Urdu and Hindi are close, so its Hindi voice gets the Urdu words in the letters it knows.

Arabic, Bengali, Turkish, Indonesian, Japanese and Korean use the voice that your Mac, Windows or phone has itself.

The program that speaks them is [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) 1.13.8 (Apache-2.0). It uses the pronunciation data of eSpeak NG (GPL-3.0), which comes with each voice. None of these is part of LimitRelay.

## The assistant (for supporters)

Its voices stay in memory while you talk, so that it answers at once. Choose who speaks each language in its settings, and hear a voice before you take it. Each is downloaded once, checked, and runs on your computer.

| Voice | Languages | Download | License |
| --- | --- | --- | --- |
| Kokoro 82M 1.0, in full precision | English, Urdu, Hindi, Spanish, French, Portuguese, Italian, Chinese | 350 MB | Apache-2.0 |
| [Supertonic 3](https://huggingface.co/Supertone/supertonic-3), ten people | 31 languages, among them Arabic, Turkish, Indonesian, Japanese, Korean, Russian and German; Urdu through Hindi letters | 129 MB | OpenRAIL-M |
| [Pocket TTS](https://huggingface.co/kyutai/pocket-tts) by Kyutai: Clara, Rosa and Jonas | English | 169 MB | CC BY 4.0 |
| Piper | the languages listed above | 20 to 70 MB | as above |

The names are ours. Clara and Rosa speak after recordings p303 and p262 of the [VCTK corpus](https://datashare.ed.ac.uk/handle/10283/3443) (University of Edinburgh, CC BY 4.0), and Jonas after a recording that its speaker gave to Kyutai's [voice donations](https://huggingface.co/kyutai/tts-voices) (CC0).

What you say is written down by Whisper large-v3-turbo, and a small Whisper model tells the language (both MIT). Clear English is written down by NVIDIA's [Parakeet](https://huggingface.co/nvidia/parakeet-tdt_ctc-110m) 110M (CC BY 4.0, 104 MB), which is much faster. Bengali and other languages without a voice here use the one of your phone or browser.

Two small models tell speech from noise and one person from another: [Silero VAD](https://github.com/snakers4/silero-vad) (MIT) and WeSpeaker's CAM++, trained on VoxCeleb and taken from the [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) releases. With **Only my voice** the assistant learns your voice from a few sentences and leaves out everybody else. What it learns is a row of numbers that stays on your computer.

With a key of your own the assistant can also speak with a bought voice: ElevenLabs, Azure Speech (with Uzma and Asad for Pakistani Urdu) or Gemini. Then what it says goes to that company, which bills you for it. Such a voice is used only for the languages you choose it for; if it does not answer, a voice of your computer goes on.
