"""Build Sacristan.html: one file with the page, its helpers, the cartridge reader, the finishing code and the
MP3 encoder inside. No cartridge is built in: Sacristan opens any cartridge folder and reads its scripts there,
so editing a script never needs a new build.
Usage: python3 build.py [out.html]   (default: index.html at the top of the repo, the page GitHub Pages serves)
To check a cartridge before recording: python3 ../pipeline/course_data.py <cartridge folder> --check
(Sacristan runs the same check when it opens a folder.)"""
import json, os, subprocess, sys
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
out_path = args[0] if args else os.path.join(REPO, 'index.html')   # the page GitHub Pages serves
if not os.path.exists(PAGES):
    sys.exit('verger/ is empty: run  git submodule update --init  first')
src = read('sacristan.src.html')
# What the offline copy keeps (offline.js): Verger's files, as the verger submodule has them (not its tests or tools),
# and the guides, from where GitHub Pages serves them. "../" puts a file at the top of the Cartridges folder.
VERGER_FILES = [f for f in subprocess.run(['git', '-C', os.path.join(REPO, 'verger'), 'ls-files'], capture_output=True, text=True).stdout.split('\n')
                if f and not f.startswith(('test/', 'tools/', '.'))]
OFFLINE = {'verger': VERGER_FILES, 'files': [
    ['../Start Here.html', 'folder/Start Here.html'], ['../READ ME FIRST.txt', 'folder/READ ME FIRST.txt'],
    ['Cartridge format.md', 'verger/FORMAT.md'], ['Design an experience.md', 'verger/DESIGN.md'],
    ['Write a cartridge with an LLM.md', 'cartridges/WRITE-WITH-AN-LLM.md'], ['Cartridges explained.md', 'cartridges/README.md']]}
for k in ('LIB', 'CARTRIDGE', 'FINISH', 'READINGS', 'READINGS_STUDIO', 'PAGES', 'DIRECTOR', 'OFFLINE', 'WORKOUTS', 'WORKOUTS_STUDIO'):
    assert src.count(f'/*{k}*/') == 1, k
out = (src.replace('/*LIB*/', read('lib.js'))
          .replace('/*CARTRIDGE*/', read('cartridge.js').replace('</script', '<\\/script'))
          .replace('/*LAME*/', LAME)
          .replace('/*FINISH*/', read('finish.js'))
          .replace('/*READINGS*/', read('readings.js').replace('</script', '<\\/script'))
          .replace('/*READINGS_STUDIO*/', read('readings-studio.js'))
          .replace('/*PAGES*/', open(PAGES, encoding='utf-8').read().replace('</script', '<\\/script'))   # Verger's converter (verger/tools/pages.js)
          .replace('/*WORKOUTS*/', open(LIFTO, encoding='utf-8').read().replace('</script', '<\\/script') + read('workouts.js').replace('</script', '<\\/script'))   # Verger's converter (verger/tools/liftoscript.js)
          .replace('/*WORKOUTS_STUDIO*/', read('workouts-studio.js'))
          .replace('/*DIRECTOR*/', read('director.js') + read('director-view.js'))
          .replace('/*OFFLINE*/', read('offline.js').replace('/*OFFLINE_FILES*/null', json.dumps(OFFLINE))))
open(out_path, 'w', encoding='utf-8').write(out)
print('wrote', out_path, len(out))
