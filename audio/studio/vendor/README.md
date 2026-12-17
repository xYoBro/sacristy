# Bundled code

`lame.min.js` is lamejs 1.2.1, the LAME MP3 encoder in JavaScript, unchanged.
Source: https://github.com/zhuker/lamejs. License: LGPL-3.0 (its own note in `lame.LICENSE`;
full texts in `LGPL-3.0.txt` and `GPL-3.0.txt`). LAME's site: https://lame.sourceforge.net.

Sacristan keeps it in its own `<script>` block, so it can be replaced with any build of lamejs.
The Apple Lossless decoder in `../media.js` is a JavaScript translation of Apple's open-source ALAC
reference decoder (https://github.com/macosforge/alac: ALACDecoder.cpp, ag_dec.c, dp_dec.c, matrix_dec.c),
Copyright (c) 2011 Apple Inc., licensed under the Apache License 2.0 (full text in `alac.LICENSE`). It was
changed from C++ to JavaScript and reads into floating point; nothing else was changed.

Everything else in this repository is MIT licensed (see `LICENSE` at the top), except the listener in
`sacristan/listen/` (see its `README.md`) and the Apple Lossless decoder above.
