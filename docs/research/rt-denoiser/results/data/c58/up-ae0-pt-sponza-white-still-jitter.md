pt-sponza-white-still-jitter after the upscaler: 1280x720, 48 frames from 16 (48 with a reference), still camera, ref noise 0.063 rms (cancelled in error and bias; error and bias in display code values of 255, exposure 1.1101). Pixels: edge 22.1 %, flip 14.7 %, rest 77.9 % (flip overlaps edge)

| arm | flicker rest | flicker edge | flicker flip | error rest | error edge | error flip | bias rest | bias edge | same-phase rest | same-phase edge | cell step mean | worst | > 10 % | settled |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| def | 0.002 | 0.010 | 0.011 | 10.4 | 18.7 | 19.6 | 10.0 | 18.3 | 0.036 | 0.080 | 20.1 % | 66.3 % | 0.109 % | 0.014 % |
| jg | 0.002 | 0.006 | 0.007 | 10.5 | 20.6 | 21.8 | 10.1 | 20.5 | 0.034 | 0.071 | 21.9 % | 71.5 % | 0.103 % | 0.022 % |
| jg-a05 | 0.002 | 0.006 | 0.007 | 10.5 | 20.5 | 21.6 | 10.1 | 20.3 | 0.034 | 0.072 | 21.7 % | 69.5 % | 0.102 % | 0.019 % |
| jg-a10 | 0.002 | 0.007 | 0.007 | 10.4 | 20.2 | 21.3 | 10.1 | 20.0 | 0.034 | 0.072 | 21.8 % | 65.0 % | 0.112 % | 0.020 % |
| jg-al2 | 0.002 | 0.006 | 0.007 | 10.5 | 20.6 | 21.8 | 10.2 | 20.5 | 0.034 | 0.071 | 21.9 % | 71.8 % | 0.104 % | 0.022 % |
| ref | 0.000 | 0.000 | 0.000 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.000 | 0.000 | 0.0 % | 0.0 % | 0.000 % | 0.000 % |

Cell step: cells inside one surface only, 8157 of 14336 cells per frame (the count over all cells is `cellAll` in the JSON).
