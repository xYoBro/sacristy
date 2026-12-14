#!/bin/zsh
# Make readable copies: for each recording Sacristan couldn't open (listed in a cartridge's Finished/finished.json),
# the Mac makes a WAV copy Chrome can read, in that cartridge's "Readable copies" folder. Full quality (24-bit WAV).
# Your recordings are only read: nothing is changed, moved or deleted. Then press Carry on in Sacristan.
#
# Double-click it (it lives in tools/ in the Sacristy repo). It finds Cartridges in iCloud Drive, or asks.
# Also: zsh "Make readable copies.command" --to /path/to/Cartridges

emulate -L zsh
setopt pipe_fail extended_glob null_glob

HERE=${0:A:h}
LIB=""
while (( $# )); do case $1 in --to) LIB=${2:A}; shift ;; esac; shift; done
ICLOUD="$HOME/Library/Mobile Documents/com~apple~CloudDocs"
if [[ -z $LIB ]]; then
  if [[ -d "$ICLOUD/Cartridges/Sources" ]]; then LIB="$ICLOUD/Cartridges"
  else LIB=$(osascript -e "POSIX path of (choose folder with prompt \"Pick your Cartridges folder\" default location (POSIX file \"$ICLOUD\"))" 2>/dev/null) || exit 1; LIB=${LIB%/}; fi
fi
[[ -d "$LIB/Sources" ]] || { print "That isn't the Cartridges folder: pick the one with Sources in it."; exit 1; }

typeset -i MADE=0 BAD=0 HAD=0
for fj in "$LIB"/Sources/*/Finished/finished.json; do
  cart=${fj:h:h}
  # the recordings that couldn't be opened, as paths inside the cartridge folder
  list=$(osascript -l JavaScript -e 'function run(a) { const s = $.NSString.stringWithContentsOfFileEncodingError(a[0], 4, null); if (!s) return "";
    const d = JSON.parse(ObjC.unwrap(s)); return Object.values(d.recordings || {}).filter((e) => e.error && e.source).map((e) => e.source).join("\n"); }' "$fj" 2>/dev/null)
  for rel in ${(f)list}; do
    src="$cart/$rel"; out="$cart/Readable copies/${rel:r}.wav"
    [[ -f $src ]] || continue
    if [[ -s $out ]]; then HAD+=1; continue; fi
    mkdir -p "${out:h}"
    if afconvert -f WAVE -d LEI24 "$src" "$out" >/dev/null 2>&1 && [[ -s $out ]]; then MADE+=1; print -r -- "Made a readable copy: $rel"
    else rm -f "$out"; BAD+=1; print -r -- "This Mac can't open it either: $rel"; fi
  done
done
if (( MADE + HAD + BAD == 0 )); then print "No recordings need a readable copy."; exit 0; fi
msg="Readable copies: $MADE made"; (( HAD )) && msg+=", $HAD already there"; (( BAD )) && msg+=", $BAD this Mac can't open either"
print -r -- "$msg. Next: in Sacristan, press Carry on."
(( BAD )) && print "Those may never have finished saving when they were recorded. An older copy (the iPhone, a backup) may be whole."
true
