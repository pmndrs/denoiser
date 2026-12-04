#!/bin/bash
# Jitter bench after the upscaler (issue #51), one capture: every arm's render-resolution output -> remodulate -> @pmndrs/upscaler -> display
# resolution, then the display scorer. Needs the arm outputs of jb-run.sh and the display reference(s) of the pathtracer's shootout-dref page.
#   jbu-run.sh <capture> <dref capture>[,<dref capture>...]     JBU_SCORE_ONLY=1 only scores
#   JBU_AE0=1: the upscaler's autoExposure off (outputs up-ae0-<arm>, tables jbu-ae0-<capture>); see JITTER-NATIVE-BENCH.md, "auto-exposure"
# One GPU job under the lock and the 10-minute cap. Scratch in C:/dev/sprint-work/jb (outputs/<capture>/up-<arm>); nothing is written
# under C:/dev/nrd-reference or into the captures.
set -u
CAP=$1
DREF=$2
REPO=/c/Users/denni/Documents/GitHub/pmndrs/denoiser/denoiser
CAPS=C:/dev/pt-shootout/captures
WORK=C:/dev/sprint-work/jb
NAT=C:/dev/pt-shootout/native-outputs
UPSCALER=${RT_UPSCALER_DIR:-C:/Users/denni/Documents/GitHub/pmndrs/denoiser/pt-sprint/bench/node_modules/@pmndrs/upscaler}
cd "$REPO"
O=$WORK/outputs/$CAP
PH=${CAP}-ph
CG=${CAP}-cguides
PFX=${JBU_AE0:+ae0-}
AEQ=${JBU_AE0:+&autoExposure=false}
# junctions: the captures the page reads, and the native outputs next to ours
node -e "
const fs=require('fs'),path=require('path');
const link=(dst,src)=>{ if(!fs.existsSync(dst)&&fs.existsSync(src)){ fs.mkdirSync(path.dirname(dst),{recursive:true}); fs.symlinkSync(src,dst,'junction'); } };
for(const c of ['$CAP','$PH','$CG',...'$DREF'.split(',')]) link('$WORK/captures/'+c,'$CAPS/'+c);
for(const d of ['nrd-relax','nrd-reblur']) link('$O/'+d,'$NAT/$CAP/'+d);
"
# exposure for the PNGs: middle grey at the mean luminance of the first reference frame (same for every arm)
EXP=$(node -e "
const fs=require('fs');const b=fs.readFileSync('$CAPS/${DREF%%,*}/frame_0000/beauty_ref_a.f32');const a=new Float32Array(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));
let s=0;for(let i=0;i<a.length;i+=3)s+=0.2126*a[i]+0.7152*a[i+1]+0.0722*a[i+2];console.log((0.18/(s/(a.length/3))).toFixed(4));")
ARMS="ours=output:$CAP/asvgf-final--svgf-auto def=output:$CAP/def jg=output:$CAP/jg ff=output:$CAP/ff jgff=output:$CAP/jgff jgfn=output:$CAP/jgfn jh=output:$CAP/jh notest=output:$CAP/notest recurrent=output:$CAP/recurrent-diffuse RELAX=output:$CAP/nrd-relax REBLUR=output:$CAP/nrd-reblur raw=capture:$CAP:diffuse area-ref=capture:$CAP:diffuse_ref"
[ -d "$CAPS/$PH" ] && ARMS="$ARMS phase-ref=capture:$PH:diffuse_phase_ref"
Q=()
# JBU_ONLY=<arm>: upscale only that arm (the rest and up-ref are reused), then score everything
for a in $ARMS; do [ -n "${JBU_ONLY:-}" ] && [ "${a%%=*}" != "$JBU_ONLY" ] && continue; Q+=("mode=upscale&capture=$CAP&input=${a#*=}&output=up-$PFX${a%%=*}&exposure=$EXP$AEQ"); done
if [ -d "$WORK/outputs/$CG/asvgf-final--svgf-auto" ]; then
  [ -z "${JBU_ONLY:-}" ] && Q+=("mode=upscale&capture=$CAP&guides=$CG&input=output:$CG/asvgf-final--svgf-auto&output=up-${PFX}cguides&exposure=$EXP$AEQ")
  [ -z "${JBU_ONLY:-}" ] && Q+=("mode=upscale&capture=$CAP&guides=$CG&input=output:$CG/jh&output=up-${PFX}cguides-jh&exposure=$EXP$AEQ")
  ARMS="$ARMS cguides=x cguides-jh=x"
fi
[ -z "${JBU_ONLY:-}" ] && Q+=("mode=upscale&capture=$CAP&input=display:$DREF&output=up-ref&exposure=$EXP")
if [ "${JBU_SCORE_ONLY:-}" != 1 ]; then
  RT_CAPTURE_DIR=$WORK RT_UPSCALER_DIR=$UPSCALER RT_NO_HMR=1 BASE=http://127.0.0.1:5231/ tools/gpu-lock.sh "JBU upscale $CAP" timeout 600 \
    node tools/rt-capture/run-headless.mjs --serve "${Q[@]}" 2>&1 | grep -E "^\{|ERROR|FAILED|GPU error" | cut -c1-260
fi
LIST=""
for a in $ARMS; do n=${a%%=*}; [ -f "$O/up-$PFX$n/up.json" ] && LIST="$LIST,$n=$O/up-$PFX$n"; done
node tools/rt-capture/jitter-edges-display.mjs $CAPS/$CAP "${LIST#,}" --ref $O/up-ref \
  --json docs/research/rt-denoiser/results/data/j/jbu-$PFX$CAP.json | tee docs/research/rt-denoiser/results/data/j/jbu-$PFX$CAP.md
