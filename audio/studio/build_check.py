"""Build the checker page, check/index.html: one file that reads a cartridge's Made by hand record in the browser.
It carries madebyhand.js inside, so a saved copy works with no connection.
Usage: python3 build_check.py [out.html]   (default: check/index.html, served at /sacristy/check/)"""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
read = lambda n: open(os.path.join(HERE, n), encoding='utf-8').read()
src = read('check.src.html')
assert src.count('/*MADEBYHAND*/') == 1
out_path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(REPO, 'check', 'index.html')
os.makedirs(os.path.dirname(out_path), exist_ok=True)
out = src.replace('/*MADEBYHAND*/', read('madebyhand.js').replace('</script', '<\\/script'))
open(out_path, 'w', encoding='utf-8').write(out)
print('wrote', out_path, len(out))
