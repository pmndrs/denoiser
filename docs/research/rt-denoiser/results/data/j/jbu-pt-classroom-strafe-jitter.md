pt-classroom-strafe-jitter after the upscaler: 1280x720, 48 frames from 16 (8 with a reference), moving camera, ref noise 0.165 rms (cancelled in error and bias; error and bias in display code values of 255, exposure 3.3747). Pixels: edge 28.0 %, rest 72.0 %

| arm | flicker rest | flicker edge | error rest | error edge | cell step mean | worst | > 10 % | settled |
|---|---|---|---|---|---|---|---|---|
| ours | 0.011 | 0.038 | 23.7 | 28.2 | 87.8 % | 743.3 % | 0.817 % | 0.970 % |
| def | 0.008 | 0.036 | 23.4 | 28.3 | 33.3 % | 76.9 % | 0.204 % | 0.242 % |
| jg | 0.010 | 0.034 | 23.8 | 30.7 | 76.1 % | 527.9 % | 0.757 % | 0.859 % |
| ff | 0.010 | 0.037 | 23.3 | 28.3 | 41.6 % | 112.3 % | 0.516 % | 0.671 % |
| jgff | 0.009 | 0.033 | 23.3 | 30.5 | 39.1 % | 104.7 % | 0.478 % | 0.592 % |
| jgfn | 0.008 | 0.032 | 23.5 | 31.1 | 34.2 % | 76.5 % | 0.241 % | 0.254 % |
| jh | 0.011 | 0.034 | 24.2 | 30.5 | 93.4 % | 731.5 % | 0.914 % | 1.051 % |
| notest | 0.010 | 0.033 | 24.1 | 30.7 | 90.3 % | 648.3 % | 0.882 % | 1.001 % |
| recurrent | 0.011 | 0.033 | 24.0 | 34.1 | 60.4 % | 155.5 % | 0.985 % | 1.256 % |
| RELAX | 0.008 | 0.035 | 24.8 | 29.5 | 27.2 % | 55.3 % | 0.146 % | 0.175 % |
| REBLUR | 0.005 | 0.026 | 30.0 | 34.8 | 25.0 % | 46.1 % | 0.098 % | 0.118 % |
| raw | 0.015 | 0.017 | 73.2 | 70.8 | 100.6 % | 389.6 % | 22.977 % | 24.815 % |
| area-ref | 0.012 | 0.037 | 12.2 | 18.0 | 20.6 % | 48.7 % | 0.065 % | 0.096 % |
| cguides | 0.011 | 0.038 | 23.9 | 29.6 | 96.8 % | 706.0 % | 0.837 % | 0.934 % |
| cguides-jh | 0.010 | 0.035 | 24.2 | 30.9 | 93.6 % | 701.8 % | 0.875 % | 0.940 % |
| ref | 0.000 | 0.000 | 0.0 | 0.0 | 0.0 % | 0.0 % | 0.000 % | n/a |

Cell step: cells inside one surface only, 6493 of 14231 cells per frame (the count over all cells is `cellAll` in the JSON). Moving camera: the floor is the noise-free input (arm area-ref).
