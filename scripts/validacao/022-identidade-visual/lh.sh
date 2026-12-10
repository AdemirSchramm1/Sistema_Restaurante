#!/usr/bin/env bash
# Uso: lh.sh <saida-prefixo> <cookieFile|-> <url> [runs]
set -u
out=$1; cookie=$2; url=$3; runs=${4:-3}
export CHROME_PATH=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome
for i in $(seq 1 $runs); do
  hdr=()
  if [ "$cookie" != "-" ]; then hdr=(--extra-headers "{\"Cookie\":\"$(cat $cookie)\"}"); fi
  node /tmp/val/lh/node_modules/lighthouse/cli/index.js "$url" --quiet --only-categories=performance --form-factor=mobile \
    --chrome-flags="--headless=new --no-sandbox" "${hdr[@]}" --output=json --output-path="$out-$i.json" >/dev/null 2>"$out-$i.err"
  node -e 'const r=require(process.argv[1]);const a=r.audits;console.log(JSON.stringify({run:process.argv[2],final:r.finalDisplayedUrl,score:r.categories.performance.score,cls:a["cumulative-layout-shift"].numericValue,lcp:Math.round(a["largest-contentful-paint"].numericValue),fcp:Math.round(a["first-contentful-paint"].numericValue),shifts:(a["layout-shifts"]?.details?.items||[]).length, fontDisplay:a["font-display"]?.score??a["font-display-insight"]?.score}))' "$out-$i.json" $i 2>/dev/null || { echo "falhou run $i"; tail -3 "$out-$i.err"; }
done
