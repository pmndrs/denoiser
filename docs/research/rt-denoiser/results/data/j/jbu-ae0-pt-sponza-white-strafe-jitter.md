pt-sponza-white-strafe-jitter after the upscaler: 1280x720, 48 frames from 16 (8 with a reference), moving camera, ref noise 0.091 rms (cancelled in error and bias; error and bias in display code values of 255, exposure 1.1386). Pixels: edge 21.7 %, rest 78.3 %

| arm | flicker rest | flicker edge | error rest | error edge | cell step mean | worst | > 10 % | settled |
|---|---|---|---|---|---|---|---|---|
| ours | 0.006 | 0.029 | 10.7 | 19.6 | 64.1 % | 161.9 % | 0.628 % | 0.818 % |
| def | 0.005 | 0.029 | 10.9 | 19.9 | 17.0 % | 36.0 % | 0.132 % | 0.084 % |
| jg | 0.005 | 0.016 | 11.6 | 24.4 | 43.4 % | 104.2 % | 0.517 % | 0.673 % |
| ff | 0.006 | 0.029 | 11.5 | 20.6 | 89.2 % | 349.8 % | 1.328 % | 1.608 % |
| jgff | 0.005 | 0.017 | 11.8 | 24.4 | 53.3 % | 198.2 % | 0.872 % | 1.002 % |
| jgfn | 0.004 | 0.016 | 11.8 | 24.6 | 23.1 % | 67.2 % | 0.140 % | 0.093 % |
| jh | 0.006 | 0.024 | 11.2 | 21.6 | 58.2 % | 123.7 % | 0.700 % | 0.889 % |
| notest | 0.006 | 0.021 | 11.2 | 22.4 | 58.3 % | 175.7 % | 0.555 % | 0.675 % |
| recurrent | 0.008 | 0.024 | 9.6 | 21.8 | 50.8 % | 107.4 % | 2.010 % | 2.462 % |
| RELAX | 0.004 | 0.025 | 10.0 | 20.8 | 10.5 % | 23.5 % | 0.020 % | 0.028 % |
| REBLUR | 0.004 | 0.019 | 12.3 | 24.5 | 5.0 % | 10.9 % | 0.000 % | 0.001 % |
| raw | 0.024 | 0.021 | 69.3 | 70.7 | 120.4 % | 273.6 % | 44.822 % | 44.384 % |
| area-ref | 0.009 | 0.030 | 6.3 | 13.9 | 10.3 % | 30.5 % | 0.010 % | 0.016 % |
| cguides | 0.006 | 0.026 | 10.9 | 21.0 | 53.0 % | 271.3 % | 0.559 % | 0.695 % |
| cguides-jh | 0.006 | 0.023 | 11.2 | 22.2 | 51.1 % | 256.4 % | 0.558 % | 0.710 % |
| ref | 0.000 | 0.000 | 0.0 | 0.0 | 0.0 % | 0.0 % | 0.000 % | n/a |

Cell step: cells inside one surface only, 7392 of 14323 cells per frame (the count over all cells is `cellAll` in the JSON). Moving camera: the floor is the noise-free input (arm area-ref).
