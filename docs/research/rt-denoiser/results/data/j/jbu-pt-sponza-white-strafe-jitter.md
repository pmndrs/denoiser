pt-sponza-white-strafe-jitter after the upscaler: 1280x720, 48 frames from 16 (8 with a reference), moving camera, ref noise 0.091 rms (cancelled in error and bias; error and bias in display code values of 255, exposure 1.1386). Pixels: edge 21.7 %, rest 78.3 %

| arm | flicker rest | flicker edge | error rest | error edge | cell step mean | worst | > 10 % | settled |
|---|---|---|---|---|---|---|---|---|
| ours | 0.008 | 0.030 | 10.7 | 19.9 | 64.0 % | 158.9 % | 0.630 % | 0.820 % |
| def | 0.010 | 0.033 | 11.1 | 20.7 | 15.6 % | 35.5 % | 0.100 % | 0.060 % |
| jg | 0.006 | 0.018 | 11.6 | 24.3 | 43.3 % | 104.2 % | 0.519 % | 0.670 % |
| ff | 0.011 | 0.033 | 11.6 | 21.4 | 87.8 % | 339.6 % | 1.310 % | 1.618 % |
| jgff | 0.009 | 0.020 | 12.1 | 25.1 | 50.4 % | 175.1 % | 0.847 % | 1.005 % |
| jgfn | 0.009 | 0.020 | 12.1 | 25.4 | 22.6 % | 70.9 % | 0.109 % | 0.068 % |
| jh | 0.007 | 0.024 | 11.2 | 21.4 | 58.1 % | 124.7 % | 0.696 % | 0.883 % |
| notest | 0.007 | 0.022 | 11.2 | 22.1 | 58.3 % | 171.6 % | 0.561 % | 0.684 % |
| recurrent | 0.010 | 0.025 | 9.6 | 22.3 | 50.4 % | 105.8 % | 2.014 % | 2.465 % |
| RELAX | 0.007 | 0.026 | 9.9 | 20.6 | 10.6 % | 24.8 % | 0.022 % | 0.030 % |
| REBLUR | 0.006 | 0.021 | 12.4 | 24.9 | 5.0 % | 11.0 % | 0.001 % | 0.001 % |
| raw | 0.006 | 0.005 | 78.2 | 83.0 | 63.5 % | 141.9 % | 6.744 % | 6.559 % |
| area-ref | 0.009 | 0.031 | 6.1 | 12.7 | 9.0 % | 20.3 % | 0.005 % | 0.008 % |
| cguides | 0.007 | 0.027 | 10.8 | 20.9 | 52.9 % | 272.7 % | 0.559 % | 0.692 % |
| cguides-jh | 0.007 | 0.024 | 11.2 | 22.0 | 51.0 % | 257.7 % | 0.558 % | 0.710 % |
| ref | 0.000 | 0.000 | 0.0 | 0.0 | 0.0 % | 0.0 % | 0.000 % | n/a |

Cell step: cells inside one surface only, 7392 of 14323 cells per frame (the count over all cells is `cellAll` in the JSON). Moving camera: the floor is the noise-free input (arm area-ref).
