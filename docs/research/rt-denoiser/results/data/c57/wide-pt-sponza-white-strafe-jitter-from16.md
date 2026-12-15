pt-sponza-white-strafe-jitter after the upscaler: 1280x720, 48 frames from 16 (8 with a reference), moving camera, ref noise 0.091 rms (cancelled in error and bias; error and bias in display code values of 255, exposure 1.1386). Pixels: edge 21.7 %, rest 78.3 %

| arm | flicker rest | flicker edge | error rest | error edge | cell step mean | worst | > 10 % | settled |
|---|---|---|---|---|---|---|---|---|
| now | 0.005 | 0.029 | 10.9 | 19.9 | 17.0 % | 36.0 % | 0.132 % | 0.084 % |
| off | 0.005 | 0.029 | 10.6 | 19.6 | 15.0 % | 31.1 % | 0.048 % | 0.066 % |
| w4 | 0.005 | 0.029 | 10.6 | 19.6 | 14.7 % | 30.5 % | 0.048 % | 0.056 % |
| w8 | 0.005 | 0.029 | 10.6 | 19.6 | 14.7 % | 48.8 % | 0.040 % | 0.049 % |
| w8all | 0.005 | 0.029 | 10.6 | 19.6 | 15.3 % | 35.0 % | 0.046 % | 0.060 % |
| RELAX | 0.004 | 0.025 | 10.0 | 20.8 | 10.5 % | 23.5 % | 0.020 % | 0.028 % |
| ref | 0.000 | 0.000 | 0.0 | 0.0 | 0.0 % | 0.0 % | 0.000 % | n/a |

Cell step: cells inside one surface only, 7392 of 14323 cells per frame (the count over all cells is `cellAll` in the JSON). Moving camera: the floor is the noise-free input (arm area-ref).
