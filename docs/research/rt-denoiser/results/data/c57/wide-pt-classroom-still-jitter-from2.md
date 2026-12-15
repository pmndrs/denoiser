pt-classroom-still-jitter after the upscaler: 1280x720, 62 frames from 2 (62 with a reference), still camera, ref noise 0.091 rms (cancelled in error and bias; error and bias in display code values of 255, exposure 3.3335). Pixels: edge 28.6 %, flip 23.5 %, rest 71.4 % (flip overlaps edge)

| arm | flicker rest | flicker edge | flicker flip | error rest | error edge | error flip | bias rest | bias edge | same-phase rest | same-phase edge | cell step mean | worst | > 10 % | settled |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| now | 0.005 | 0.016 | 0.019 | 21.5 | 24.8 | 25.2 | 21.4 | 24.2 | 0.049 | 0.082 | 9.7 % | 78.5 % | 0.264 % | 0.001 % |
| off | 0.005 | 0.017 | 0.020 | 21.8 | 24.9 | 25.3 | 21.7 | 24.3 | 0.043 | 0.084 | 23.5 % | 167.2 % | 0.376 % | 0.029 % |
| w4 | 0.004 | 0.016 | 0.019 | 21.6 | 24.8 | 25.2 | 21.5 | 24.3 | 0.039 | 0.081 | 9.1 % | 56.3 % | 0.236 % | 0.001 % |
| w8 | 0.004 | 0.016 | 0.020 | 21.6 | 24.8 | 25.2 | 21.5 | 24.3 | 0.038 | 0.081 | 10.0 % | 48.7 % | 0.228 % | 0.001 % |
| w8all | 0.004 | 0.016 | 0.020 | 21.6 | 24.8 | 25.2 | 21.5 | 24.3 | 0.039 | 0.082 | 10.5 % | 48.7 % | 0.230 % | 0.001 % |
| RELAX | 0.005 | 0.015 | 0.017 | 25.1 | 27.0 | 26.9 | 25.1 | 26.5 | 0.052 | 0.094 | 9.8 % | 62.3 % | 0.266 % | 0.002 % |
| ref | 0.000 | 0.000 | 0.000 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.000 | 0.000 | 0.0 % | 0.0 % | 0.000 % | 0.000 % |

Cell step: cells inside one surface only, 6846 of 14346 cells per frame (the count over all cells is `cellAll` in the JSON).
