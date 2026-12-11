pt-sponza-white-strafe-jitter after the upscaler: 1280x720, 48 frames from 16 (8 with a reference), moving camera, ref noise 0.091 rms (cancelled in error and bias; error and bias in display code values of 255, exposure 1.1386). Pixels: edge 21.7 %, rest 78.3 %

| arm | flicker rest | flicker edge | error rest | error edge | cell step mean | worst | > 10 % | settled |
|---|---|---|---|---|---|---|---|---|
| def | 0.005 | 0.029 | 10.9 | 19.9 | 17.0 % | 36.0 % | 0.132 % | 0.084 % |
| jg | 0.004 | 0.016 | 11.8 | 24.6 | 23.1 % | 67.2 % | 0.140 % | 0.093 % |
| jg-a05 | 0.004 | 0.016 | 11.7 | 24.4 | 23.2 % | 59.2 % | 0.143 % | 0.094 % |
| jg-a10 | 0.004 | 0.018 | 11.5 | 23.6 | 24.1 % | 60.3 % | 0.150 % | 0.099 % |
| jg-al2 | 0.004 | 0.016 | 11.8 | 24.6 | 23.2 % | 67.2 % | 0.140 % | 0.093 % |
| ref | 0.000 | 0.000 | 0.0 | 0.0 | 0.0 % | 0.0 % | 0.000 % | n/a |

Cell step: cells inside one surface only, 7392 of 14323 cells per frame (the count over all cells is `cellAll` in the JSON). Moving camera: the floor is the noise-free input (arm area-ref).
