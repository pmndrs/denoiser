pt-classroom-strafe-jitter after the upscaler: 1280x720, 48 frames from 16 (8 with a reference), moving camera, ref noise 0.165 rms (cancelled in error and bias; error and bias in display code values of 255, exposure 3.3747). Pixels: edge 28.0 %, rest 72.0 %

| arm | flicker rest | flicker edge | error rest | error edge | cell step mean | worst | > 10 % | settled |
|---|---|---|---|---|---|---|---|---|
| def | 0.008 | 0.034 | 23.4 | 28.0 | 35.8 % | 76.9 % | 0.234 % | 0.274 % |
| jg | 0.008 | 0.030 | 23.6 | 31.1 | 36.8 % | 95.2 % | 0.267 % | 0.281 % |
| jg-a05 | 0.008 | 0.030 | 23.6 | 30.9 | 36.8 % | 95.7 % | 0.268 % | 0.285 % |
| jg-a10 | 0.008 | 0.031 | 23.5 | 30.4 | 36.6 % | 94.5 % | 0.262 % | 0.278 % |
| jg-al2 | 0.008 | 0.030 | 23.6 | 31.1 | 36.8 % | 95.2 % | 0.265 % | 0.281 % |
| ref | 0.000 | 0.000 | 0.0 | 0.0 | 0.0 % | 0.0 % | 0.000 % | n/a |

Cell step: cells inside one surface only, 6493 of 14231 cells per frame (the count over all cells is `cellAll` in the JSON). Moving camera: the floor is the noise-free input (arm area-ref).
