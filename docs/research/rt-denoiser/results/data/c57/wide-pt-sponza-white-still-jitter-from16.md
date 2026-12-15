pt-sponza-white-still-jitter after the upscaler: 1280x720, 48 frames from 16 (48 with a reference), still camera, ref noise 0.063 rms (cancelled in error and bias; error and bias in display code values of 255, exposure 1.1101). Pixels: edge 22.1 %, flip 14.7 %, rest 77.9 % (flip overlaps edge)

| arm | flicker rest | flicker edge | flicker flip | error rest | error edge | error flip | bias rest | bias edge | same-phase rest | same-phase edge | cell step mean | worst | > 10 % | settled |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| now | 0.002 | 0.010 | 0.011 | 10.4 | 18.7 | 19.6 | 10.0 | 18.3 | 0.036 | 0.080 | 20.1 % | 66.3 % | 0.109 % | 0.014 % |
| off | 0.002 | 0.010 | 0.011 | 9.5 | 18.1 | 19.0 | 9.3 | 17.8 | 0.026 | 0.073 | 14.4 % | 65.6 % | 0.014 % | 0.002 % |
| w4 | 0.002 | 0.010 | 0.011 | 9.7 | 18.2 | 19.1 | 9.5 | 17.9 | 0.026 | 0.073 | 13.9 % | 66.7 % | 0.024 % | 0.005 % |
| w8 | 0.002 | 0.010 | 0.011 | 9.6 | 18.1 | 19.0 | 9.4 | 17.8 | 0.026 | 0.073 | 11.7 % | 67.0 % | 0.013 % | 0.012 % |
| w8all | 0.002 | 0.010 | 0.011 | 9.5 | 18.1 | 19.0 | 9.3 | 17.8 | 0.026 | 0.073 | 14.1 % | 67.0 % | 0.017 % | 0.002 % |
| RELAX | 0.002 | 0.008 | 0.010 | 8.9 | 19.1 | 20.5 | 8.8 | 19.0 | 0.032 | 0.069 | 5.2 % | 27.7 % | 0.002 % | 0.000 % |
| ref | 0.000 | 0.000 | 0.000 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.000 | 0.000 | 0.0 % | 0.0 % | 0.000 % | 0.000 % |

Cell step: cells inside one surface only, 8157 of 14336 cells per frame (the count over all cells is `cellAll` in the JSON).
