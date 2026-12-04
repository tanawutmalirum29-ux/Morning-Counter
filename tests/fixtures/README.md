# Recording metadata fixture

`recording-stream.webm` is an original synthetic 0.6-second VP9/Opus test clip:
64×64 solid green, 10 fps, with a 440 Hz mono tone at 48 kHz. It contains no
gameplay, customer content, external samples, or third-party artwork.

It was generated locally with FFmpeg's `color` and `sine` sources:

```sh
ffmpeg -f lavfi -i color=c=0x36563e:size=64x64:rate=10 \
  -f lavfi -i sine=frequency=440:sample_rate=48000 -t 0.6 \
  -c:v libvpx-vp9 -deadline realtime -cpu-used 8 \
  -c:a libopus -b:a 24k -f webm -live 1 -write_crc32 0 recording-stream.webm
```

The FFmpeg SeekHead and padding Void were removed with the locked
`@fix-webm-duration/parser`, retaining the original encoded packets. The
resulting unindexed, open-ended stream has no Duration element, matching the
relevant MediaRecorder output. Tests also construct two unknown-sized Clusters
from these original packets to cover Chromium's streaming container layout.
