pt-classroom-still-jitter after the upscaler: 1280x720, 48 frames from 16 (48 with a reference), still camera, ref noise 0.091 rms (cancelled in error and bias; error and bias in display code values of 255, exposure 3.3335). Pixels: edge 28.6 %, flip 23.5 %, rest 71.4 % (flip overlaps edge)

| arm | flicker rest | flicker edge | flicker flip | error rest | error edge | error flip | bias rest | bias edge | same-phase rest | same-phase edge | cell step mean | worst | > 10 % | settled |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| def | 0.003 | 0.010 | 0.012 | 21.4 | 24.3 | 24.7 | 21.3 | 24.0 | 0.035 | 0.062 | 5.5 % | 18.6 % | 0.001 % | 0.001 % |
| jg | 0.002 | 0.008 | 0.009 | 21.1 | 26.5 | 27.0 | 21.0 | 26.3 | 0.035 | 0.064 | 6.2 % | 18.6 % | 0.004 % | 0.003 % |
| jg-a05 | 0.002 | 0.008 | 0.009 | 21.1 | 26.4 | 26.9 | 21.0 | 26.2 | 0.035 | 0.063 | 6.2 % | 18.7 % | 0.002 % | 0.002 % |
| jg-a10 | 0.002 | 0.008 | 0.009 | 21.0 | 26.1 | 26.6 | 21.0 | 25.8 | 0.035 | 0.062 | 6.2 % | 18.8 % | 0.002 % | 0.002 % |
| jg-al2 | 0.002 | 0.008 | 0.009 | 21.1 | 26.5 | 27.0 | 21.0 | 26.3 | 0.035 | 0.064 | 6.2 % | 18.6 % | 0.004 % | 0.003 % |
| ref | 0.000 | 0.000 | 0.000 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.000 | 0.000 | 0.0 % | 0.0 % | 0.000 % | 0.000 % |

Cell step: cells inside one surface only, 6847 of 14346 cells per frame (the count over all cells is `cellAll` in the JSON).
