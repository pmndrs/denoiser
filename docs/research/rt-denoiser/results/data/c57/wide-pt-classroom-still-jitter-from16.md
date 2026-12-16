pt-classroom-still-jitter after the upscaler: 1280x720, 48 frames from 16 (48 with a reference), still camera, ref noise 0.091 rms (cancelled in error and bias; error and bias in display code values of 255, exposure 3.3335). Pixels: edge 28.6 %, flip 23.5 %, rest 71.4 % (flip overlaps edge)

| arm | flicker rest | flicker edge | flicker flip | error rest | error edge | error flip | bias rest | bias edge | same-phase rest | same-phase edge | cell step mean | worst | > 10 % | settled |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| now | 0.003 | 0.010 | 0.012 | 21.4 | 24.3 | 24.7 | 21.3 | 24.0 | 0.035 | 0.062 | 5.5 % | 18.6 % | 0.001 % | 0.001 % |
| off | 0.003 | 0.011 | 0.012 | 21.7 | 24.5 | 24.8 | 21.7 | 24.2 | 0.033 | 0.064 | 20.8 % | 167.2 % | 0.032 % | 0.029 % |
| w4 | 0.002 | 0.010 | 0.012 | 21.5 | 24.3 | 24.7 | 21.4 | 24.1 | 0.029 | 0.061 | 5.6 % | 24.7 % | 0.002 % | 0.001 % |
| w8 | 0.002 | 0.010 | 0.012 | 21.5 | 24.3 | 24.7 | 21.4 | 24.1 | 0.029 | 0.061 | 6.1 % | 35.8 % | 0.002 % | 0.001 % |
| w8all | 0.002 | 0.010 | 0.012 | 21.5 | 24.3 | 24.7 | 21.5 | 24.1 | 0.029 | 0.061 | 6.8 % | 37.2 % | 0.006 % | 0.001 % |
| RELAX | 0.002 | 0.009 | 0.010 | 24.4 | 26.0 | 25.9 | 24.4 | 25.7 | 0.037 | 0.070 | 6.5 % | 42.6 % | 0.005 % | 0.002 % |
| ref | 0.000 | 0.000 | 0.000 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.000 | 0.000 | 0.0 % | 0.0 % | 0.000 % | 0.000 % |

Cell step: cells inside one surface only, 6847 of 14346 cells per frame (the count over all cells is `cellAll` in the JSON).
