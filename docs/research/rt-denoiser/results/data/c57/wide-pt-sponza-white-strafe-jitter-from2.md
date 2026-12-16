pt-sponza-white-strafe-jitter after the upscaler: 1280x720, 62 frames from 2 (8 with a reference), moving camera, ref noise 0.091 rms (cancelled in error and bias; error and bias in display code values of 255, exposure 1.1386). Pixels: edge 21.7 %, rest 78.3 %

| arm | flicker rest | flicker edge | error rest | error edge | cell step mean | worst | > 10 % | settled |
|---|---|---|---|---|---|---|---|---|
| now | 0.007 | 0.035 | 10.9 | 19.9 | 30.5 % | 192.4 % | 1.485 % | 0.084 % |
| off | 0.007 | 0.035 | 10.6 | 19.6 | 21.2 % | 181.5 % | 0.554 % | 0.066 % |
| w4 | 0.007 | 0.035 | 10.6 | 19.6 | 21.9 % | 105.9 % | 0.691 % | 0.056 % |
| w8 | 0.007 | 0.035 | 10.6 | 19.6 | 21.1 % | 182.7 % | 0.558 % | 0.049 % |
| w8all | 0.007 | 0.035 | 10.6 | 19.6 | 21.5 % | 182.7 % | 0.563 % | 0.060 % |
| RELAX | 0.007 | 0.032 | 10.0 | 20.8 | 16.5 % | 135.0 % | 0.595 % | 0.028 % |
| ref | 0.000 | 0.000 | 0.0 | 0.0 | 0.0 % | 0.0 % | 0.000 % | n/a |

Cell step: cells inside one surface only, 7370 of 14323 cells per frame (the count over all cells is `cellAll` in the JSON). Moving camera: the floor is the noise-free input (arm area-ref).
