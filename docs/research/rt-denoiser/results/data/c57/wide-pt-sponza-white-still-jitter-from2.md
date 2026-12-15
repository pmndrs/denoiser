pt-sponza-white-still-jitter after the upscaler: 1280x720, 62 frames from 2 (62 with a reference), still camera, ref noise 0.063 rms (cancelled in error and bias; error and bias in display code values of 255, exposure 1.1101). Pixels: edge 22.1 %, flip 14.7 %, rest 77.9 % (flip overlaps edge)

| arm | flicker rest | flicker edge | flicker flip | error rest | error edge | error flip | bias rest | bias edge | same-phase rest | same-phase edge | cell step mean | worst | > 10 % | settled |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| now | 0.004 | 0.016 | 0.018 | 11.6 | 20.1 | 21.0 | 10.6 | 19.0 | 0.050 | 0.103 | 30.8 % | 125.8 % | 1.159 % | 0.014 % |
| off | 0.004 | 0.016 | 0.019 | 9.8 | 19.0 | 20.0 | 9.5 | 18.3 | 0.034 | 0.095 | 20.9 % | 181.3 % | 0.542 % | 0.002 % |
| w4 | 0.004 | 0.016 | 0.019 | 10.1 | 19.1 | 20.1 | 9.7 | 18.4 | 0.035 | 0.095 | 22.5 % | 157.2 % | 0.615 % | 0.005 % |
| w8 | 0.004 | 0.016 | 0.019 | 9.9 | 19.0 | 20.0 | 9.5 | 18.3 | 0.033 | 0.094 | 19.9 % | 201.5 % | 0.541 % | 0.012 % |
| w8all | 0.004 | 0.016 | 0.019 | 9.9 | 19.0 | 20.0 | 9.5 | 18.3 | 0.034 | 0.095 | 21.8 % | 201.5 % | 0.544 % | 0.002 % |
| RELAX | 0.004 | 0.015 | 0.016 | 9.3 | 19.9 | 21.3 | 9.2 | 19.6 | 0.048 | 0.093 | 12.4 % | 160.5 % | 0.442 % | 0.000 % |
| ref | 0.000 | 0.000 | 0.000 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.000 | 0.000 | 0.0 % | 0.0 % | 0.000 % | 0.000 % |

Cell step: cells inside one surface only, 8157 of 14336 cells per frame (the count over all cells is `cellAll` in the JSON).
