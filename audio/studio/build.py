"""Build Sacristan.html: one file with the page, its helpers, the cartridge reader, the finishing code and the
MP3 encoder inside. No cartridge is built in: Sacristan opens any cartridge folder and reads its scripts there,
so editing a script never needs a new build.
Usage: python3 build.py [out.html]   (default: make/index.html, the page GitHub Pages serves at /sacristy/make/)
To check a cartridge before recording: python3 ../pipeline/course_data.py <cartridge folder> --check
(Sacristan runs the same check when it opens a folder.)"""
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
PAGES = os.path.join(REPO, 'verger', 'tools', 'pages.js')   # Verger's own page converter, from the verger submodule
LIFTO = os.path.join(REPO, 'verger', 'tools', 'liftoscript.js')   # and its lifting-program converter


def read(*p):
    return open(os.path.join(HERE, *p), encoding='utf-8').read()


# Tests can build with a stand-in encoder (SACRISTY_LAME_STUB=1): it returns the samples as bytes, not an MP3.
LAME = (read('vendor', 'lame.min.js').replace('</script', '<\\/script') if not os.environ.get('SACRISTY_LAME_STUB') else
        'const lamejs = { Mp3Encoder: function () { this.encodeBuffer = (p) => new Int8Array(p.buffer.slice(p.byteOffset, p.byteOffset + p.byteLength)); this.flush = () => new Int8Array(0); } };')
args = [a for a in sys.argv[1:] if not a.endswith('.json')]   # an old cartridge argument is ignored
out_path = args[0] if args else os.path.join(REPO, 'make', 'index.html')   # the page GitHub Pages serves
if not os.path.exists(PAGES):
    sys.exit('verger/ is empty: run  git submodule update --init  first')
src = read('sacristan.src.html')
# The one plain file Sacristan keeps at the top of the Cartridges folder (readme.js).
README_TEXT = open(os.path.join(REPO, 'folder', 'READ ME FIRST.txt'), encoding='utf-8').read()
STUDIO_README_TEXT = open(os.path.join(REPO, 'folder', 'Studio READ ME FIRST.txt'), encoding='utf-8').read()
for k in ('LIB', 'CARTRIDGE', 'FINISH', 'MEDIA', 'READINGS', 'READINGS_STUDIO', 'PAGES', 'DIRECTOR', 'README', 'WORKOUTS', 'WORKOUTS_STUDIO', 'WHOLE', 'WHOLE_STUDIO', 'NAV', 'LOOK', 'SHELL', 'PICTURES', 'PICTURES_STUDIO', 'MADEBYHAND'):
    assert src.count(f'/*{k}*/') == 1, k
out = (src.replace('/*LIB*/', read('lib.js'))
          .replace('/*CARTRIDGE*/', read('cartridge.js').replace('</script', '<\\/script'))
          .replace('/*LAME*/', LAME)
          .replace('/*FINISH*/', read('finish.js'))
          .replace('/*MEDIA*/', read('media.js').replace('</script', '<\\/script'))   # reads recordings a piece at a time; Apple Lossless
          .replace('/*READINGS*/', read('readings.js').replace('</script', '<\\/script'))
          .replace('/*READINGS_STUDIO*/', read('readings-studio.js') + read('readings-director.js') + read('book-editor.js'))
          .replace('/*PICTURES*/', read('pictures.js').replace('</script', '<\\/script'))   # a picture for each book (pure)
          .replace('/*PICTURES_STUDIO*/', read('pictures-studio.js'))   # its page in the director's view, fetching and packing
          .replace('/*PAGES*/', open(PAGES, encoding='utf-8').read().replace('</script', '<\\/script'))   # Verger's converter (verger/tools/pages.js)
          .replace('/*WORKOUTS*/', open(LIFTO, encoding='utf-8').read().replace('</script', '<\\/script') + read('workouts.js').replace('</script', '<\\/script'))   # Verger's converter (verger/tools/liftoscript.js)
          .replace('/*WORKOUTS_STUDIO*/', read('workouts-studio.js'))
          .replace('/*WHOLE*/', (read('whole.js') + '\n' + read('listen.js') + '\n' + read('sort.js') + '\n' + read('shape.js') + '\n' + read('producer.js') + '\n' + read('producer-ai.js')).replace('</script', '<\\/script'))   # the one cartridge file (pure)
          .replace('/*WHOLE_STUDIO*/', read('whole-studio.js') + '\n' + read('whole-voice.js') + '\n' + read('whole-director.js') + '\n' + read('listen-studio.js') + '\n' + read('sort-studio.js') + '\n' + read('shape-studio.js') + '\n' + read('organize-studio.js'))   # its screen, the Inbox, its outline
          .replace('/*DIRECTOR*/', read('director.js') + read('director-view.js') + read('review.js') + read('director-help.js') + read('edition.js') + read('desk-import.js') + read('recovery.js') + read('safecopy.js') + read('outline.js') + read('phone.js') + read('page-editor.js'))   # Help, the same on every kind
          .replace('/*MADEBYHAND*/', read('madebyhand.js') + read('madebyhand-studio.js'))   # the signed record of how each recording was made
          .replace('/*LOOK*/', read('look.css'))   # the shell's own rules, after every screen's
          .replace('/*SHELL*/', read('shell.js'))   # the header on every screen: Desk or Record, the guide, covers
          .replace('/*NAV*/', read('nav.js'))   # getting around: the bar on every screen, and the browser's Back
          .replace('/*README*/', (read('readme.js') + read('folders.js')).replace('/*README_TEXT*/null', json.dumps(README_TEXT).replace('</', '<\\/')).replace('/*STUDIO_README_TEXT*/null', json.dumps(STUDIO_README_TEXT).replace('</', '<\\/'))))
open(out_path, 'w', encoding='utf-8').write(out)
print('wrote', out_path, len(out))
