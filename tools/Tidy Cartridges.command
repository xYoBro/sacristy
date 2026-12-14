#!/bin/zsh
# Tidy Cartridges: once, after "Move to Cartridges". Leaves the Cartridges folder holding only your data.
#
#   Before: Cartridges/ with READ ME FIRST.txt, Start Here.html, the .verger.zip files, Sources/,
#           MP3s for any player/<title>/ and Sacristy (offline copy)/
#   After:  Cartridges/ with READ ME FIRST.txt, the .verger.zip files and Sources/, each cartridge's plain MP3s
#           now inside its own folder: Sources/<cartridge>/<title> - MP3s/
#           Beside it, "Cartridges - old app files/" holds Start Here.html, the old offline copy (with its logs) and
#           anything that didn't match a cartridge. Look it over, then put it in the Trash when you're happy.
#
# Nothing is deleted. The files are counted and sized before and after, and the two must match.
# The apps now live at their web addresses; a copy of the Sacristy repository at ~/Code/sacristy is the offline spare,
# and this sets it up (or brings it up to date) when git is on this Mac.
#
# Double-click it. (Also: zsh "Tidy Cartridges.command" --to /path/to/Cartridges [--no-clone] [--quiet])

emulate -L zsh
setopt pipe_fail extended_glob null_glob
zmodload zsh/stat

ICLOUD="$HOME/Library/Mobile Documents/com~apple~CloudDocs"
REPO_URL="https://github.com/xYoBro/sacristy.git"
CODE="$HOME/Code/sacristy"
LIB=""; QUIET=""; CLONE=1
while (( $# )); do case $1 in --to) LIB=${2:A}; shift ;; --quiet) QUIET=1 ;; --no-clone) CLONE="" ;; esac; shift; done

alert() { [[ -n $QUIET ]] || osascript -e "display alert \"${1//\"/\\\"}\" message \"${2//\"/\\\"}\"" >/dev/null 2>&1; print -r -- "$1 $2"; }

if [[ -z $LIB ]]; then
  if [[ -d "$ICLOUD/Cartridges/Sources" ]]; then LIB="$ICLOUD/Cartridges"
  else
    LIB=$(osascript -e "POSIX path of (choose folder with prompt \"Pick your Cartridges folder (in iCloud Drive)\" default location (POSIX file \"$ICLOUD\"))" 2>/dev/null) || exit 1
    LIB=${LIB%/}
  fi
fi
[[ -d "$LIB/Sources" ]] || { alert "That isn't the Cartridges folder" "Pick the folder with Sources in it. Nothing was changed."; exit 1; }
if [[ -d "$LIB/Studio" || -d "$LIB/Players" ]]; then
  alert "Run Move to Cartridges first" "This folder still has Studio or Players in it. Run Move to Cartridges once, then this. Nothing was changed."; exit 1
fi
if [[ ! -e "$LIB/Sacristy (offline copy)" && ! -e "$LIB/MP3s for any player" && ! -e "$LIB/Start Here.html" ]]; then
  alert "Already tidy" "Your Cartridges folder holds only your cartridges and their sources. Nothing to do."; exit 0
fi

OLD="${LIB:h}/Cartridges - old app files"
STAMP=$(date +%Y-%m-%d_%H%M)
[[ -e $OLD ]] && OLD="$OLD $STAMP"
typeset -i k=2; local base=$OLD; while [[ -e $OLD ]]; do OLD="$base ($k)"; k+=1; done   # always a new, empty folder
mkdir -p "$OLD" || { alert "Couldn't make a folder" "Couldn't make ${OLD:t} next to Cartridges. Nothing was changed."; exit 1; }
LOG="$OLD/Tidy Cartridges $STAMP.txt"
say() { print -r -- "$*"; print -r -- "$*" >> "$LOG"; }

# Every file, counted and sized (iCloud's placeholders for files not on this Mac count as they are; moving keeps them).
tally() {   # tally <folder>...: prints "<files> <bytes>"
  local -i n=0 b=0; local f; local -a st
  for d in "$@"; do for f in "$d"/**/*(D.N); do
    [[ ${f:t} == .DS_Store || $f == $LOG ]] && continue
    zstat -A st +size -- "$f" 2>/dev/null && { n+=1; b+=${st[1]}; }
  done; done
  print -r -- "$n $b"
}
BEFORE=$(tally "$LIB")
say "Tidying $LIB"
say "Before: ${BEFORE% *} files, ${BEFORE#* } bytes"

# The name a cartridge's MP3 folder gets: its title, safe on any computer (as Sacristan writes it).
plain() { local t=${1//[\\\/:*?\"<>|]/ }; t=${(j: :)${=t}}; while [[ $t == *[.\ ] ]]; do t=${t%?}; done; print -r -- "$t"; }
title_of() { sed -n 's/^[[:space:]]*"title"[[:space:]]*:[[:space:]]*"\(.*\)"[[:space:]]*,\{0,1\}[[:space:]]*$/\1/p' "$1" | head -1; }

# 1. Each cartridge's plain MP3s go inside its own folder in Sources.
typeset -i NMP3=0
PLAIN="$LIB/MP3s for any player"
if [[ -d $PLAIN ]]; then
  for d in "$PLAIN"/*(D/); do
    want=$(plain "${d:t}"); dest=""
    for cj in "$LIB"/Sources/*/cartridge.json; do
      t=$(title_of "$cj")
      if [[ -n $t && $(plain "$t") == "$want" ]]; then dest="${cj:h}/$want - MP3s"; break; fi
    done
    if [[ -z $dest ]]; then
      mkdir -p "$OLD/MP3s for any player" && mv -n "$d" "$OLD/MP3s for any player/" && say "No cartridge is called ${d:t}: its MP3s are in ${OLD:t} › MP3s for any player"
    elif [[ -e $dest ]]; then
      mkdir -p "$OLD/MP3s for any player" && mv -n "$d" "$OLD/MP3s for any player/" && say "${dest#$LIB/} was already there, so the older ${d:t} MP3s are in ${OLD:t} › MP3s for any player"
    else
      mv -n "$d" "$dest" && NMP3+=1 && say "Moved: MP3s for any player › ${d:t}  to  ${dest#$LIB/}"
    fi
  done
  rm -f "$PLAIN/.DS_Store"
  if ! rmdir "$PLAIN" 2>/dev/null; then
    mkdir -p "$OLD" && for f in "$PLAIN"/*(DN); do mkdir -p "$OLD/MP3s for any player" && mv -n "$f" "$OLD/MP3s for any player/"; done
    rmdir "$PLAIN" 2>/dev/null; say "Other files from MP3s for any player are in ${OLD:t} › MP3s for any player"
  fi
fi

# 2. The app files leave: the offline copy (with its logs) and Start Here. The apps live at their web addresses now.
for x in "Sacristy (offline copy)" "Start Here.html"; do
  [[ -e "$LIB/$x" ]] || continue
  mv -n "$LIB/$x" "$OLD/" && say "Moved out: $x  to  ${OLD:t}" || say "Couldn't move $x (it's still in Cartridges)"
done

# 3. The counts must match: everything in Cartridges and the old-files folder now, against Cartridges before.
AFTER=$(tally "$LIB" "$OLD")
say "After: ${AFTER% *} files, ${AFTER#* } bytes (Cartridges and ${OLD:t} together)"
if [[ $BEFORE != $AFTER ]]; then
  say "THE COUNTS DON'T MATCH. Nothing was deleted, but check before you trash anything."
  alert "Check before you trash anything" "Before: ${BEFORE% *} files. After: ${AFTER% *} files. Nothing was deleted, but the numbers differ (iCloud may still have been downloading). The details are in ${LOG:t}, in ${OLD:t}."
  exit 1
fi
say "All ${AFTER% *} files are accounted for."

# 4. The offline spare: a copy of the Sacristy repository at ~/Code/sacristy.
SPARE=""
if [[ -n $CLONE ]]; then
  if ! xcode-select -p >/dev/null 2>&1; then SPARE="git isn't set up on this Mac, so there's no offline copy at ~/Code/sacristy yet. The apps work at their web addresses."
  elif [[ -d "$CODE/.git" ]]; then
    if git -C "$CODE" pull --quiet --recurse-submodules >/dev/null 2>&1 && git -C "$CODE" submodule update --init --quiet >/dev/null 2>&1; then SPARE="The offline copy at ~/Code/sacristy is up to date."
    else SPARE="Couldn't bring ~/Code/sacristy up to date (are you online?). It's still there as it was."; fi
  elif [[ -e $CODE ]]; then SPARE="Something else is already at ~/Code/sacristy, so I left it alone."
  else
    mkdir -p "${CODE:h}" && git clone --quiet --recurse-submodules "$REPO_URL" "$CODE" >/dev/null 2>&1 \
      && SPARE="The offline copy is at ~/Code/sacristy (open index.html in Chrome with no internet)." \
      || SPARE="Couldn't copy the Sacristy repository to ~/Code/sacristy (are you online?). The apps work at their web addresses."
  fi
  say "$SPARE"
fi

alert "Cartridges is tidy" "It now holds only READ ME FIRST, your cartridges and Sources (each cartridge's MP3s are in its own folder there). All ${AFTER% *} files are accounted for. ${SPARE}

When you're happy, put these in the Trash: ${OLD:t}, Move to Cartridges and Move to Cartridges.zip."
exit 0
