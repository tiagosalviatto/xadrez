#!/bin/bash
# bash esteira/stages/05-publicacao/publica.sh <versao> <jogo> "<commit message>"   (from arcade/)  Bumps, checks, commits, pushes, waits until it is live and plays there.
# PROTO goes up with every new game: a phone with the old catalogue would refuse the room.
set -eo pipefail; V=$1; G=$2; MSG=$3; OUT=${OUT:-$(mktemp -d)}
sed -i -E "s/VERSAO = '[^']+'/VERSAO = '$V'/" src/config.js; sed -i -E "s/\?v=[0-9]+/?v=${V//./}/g" index.html; grep -q "VERSAO = '$V'" <(git show HEAD:./src/config.js) && { echo "essa versão já foi"; exit 1; }
P=$(git show HEAD:./src/sala.js | grep -oE "PROTO = [0-9]+" | grep -oE "[0-9]+"); sed -i -E "s/PROTO = [0-9]+/PROTO = $((P+1))/" src/sala.js
sed -i -E "s/versão [0-9.]+\)/versão $V)/; s/\*\*v[0-9.]+\*\*/**v$V**/" PASSOS-TIAGO.md
node testes/sala.test.mjs | grep -E "fail 0$"; node testes/lobby.mjs "$OUT" | tail -1 | grep "TUDO OK"
git add -A . 2>/dev/null; git commit -qm "$MSG

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"; git fetch -q; [ -z "$(git log --oneline HEAD..origin/main)" ] || { echo "main andou: olhe antes"; exit 1; }
git push origin HEAD:main 2>&1 | tail -1
node --use-system-ca -e "(async()=>{for(let i=0;i<40;i++){const t=await(await fetch('https://tiagosalviatto.github.io/xadrez/arcade/src/config.js?x='+Date.now())).text();if(t.includes(\"'$V'\")){console.log('$V no ar');return}await new Promise(r=>setTimeout(r,5000))}console.log('FALHA: não apareceu');process.exit(1)})()"
BASE=https://tiagosalviatto.github.io/xadrez/arcade/ node testes/treino.mjs "$OUT" 0.45 $G:${MS:-60000} | tail -8
REAL=1 LIMITE=${LIMITE:-200000} BASE=https://tiagosalviatto.github.io/xadrez/arcade/ node testes/jogo.mjs $G 2 "$OUT" ${MS:-60000} 0 | tail -9
echo PUBLICADO
