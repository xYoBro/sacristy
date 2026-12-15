Made-up sound for test/media.test.js: tones and noise, no one's voice. Each .m4a is Apple Lossless made from the
.wav beside it with ffmpeg, so a right decoder gives exactly the WAV's samples.

ffmpeg -f lavfi -i "aevalsrc=0.4*sin(2*PI*(220+200*t)*t)*lt(t\,0.6)+0.5*(random(0)*2-1)*gte(t\,0.6)*lt(t\,0.8)+0.2*sin(2*PI*330*t)*gte(t\,0.8):s=8000:d=1.3" -c:a pcm_s16le tone16.wav
ffmpeg -i tone16.wav -c:a alac -sample_fmt s16p tone16.m4a
ffmpeg -f lavfi -i "aevalsrc=0.4*sin(2*PI*260*t)|0.3*sin(2*PI*410*t)+0.4*(random(1)*2-1)*gt(t\,0.5)*lt(t\,0.7):s=11025:d=1.1" -c:a pcm_s24le st24.wav
ffmpeg -i st24.wav -c:a alac -sample_fmt s32p st24.m4a
