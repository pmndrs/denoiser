pt-classroom-strafe-jitter after the upscaler: 1280x720, 48 frames from 16 (8 with a reference), moving camera, ref noise 0.165 rms (cancelled in error and bias; error and bias in display code values of 255, exposure 3.3747). Pixels: edge 28.0 %, rest 72.0 %

| arm | flicker rest | flicker edge | error rest | error edge | cell step mean | worst | > 10 % | settled |
|---|---|---|---|---|---|---|---|---|
| ours | 0.011 | 0.037 | 23.8 | 28.0 | 89.6 % | 741.7 % | 0.839 % | 0.987 % |
| def | 0.008 | 0.034 | 23.4 | 28.0 | 35.8 % | 76.9 % | 0.234 % | 0.274 % |
| jg | 0.010 | 0.032 | 23.9 | 30.7 | 77.7 % | 526.0 % | 0.777 % | 0.882 % |
| ff | 0.010 | 0.036 | 23.3 | 27.9 | 44.0 % | 111.5 % | 0.539 % | 0.689 % |
| jgff | 0.009 | 0.031 | 23.3 | 30.4 | 41.5 % | 104.3 % | 0.502 % | 0.616 % |
| jgfn | 0.008 | 0.030 | 23.6 | 31.1 | 36.8 % | 95.2 % | 0.267 % | 0.281 % |
| jh | 0.010 | 0.032 | 24.2 | 30.6 | 95.5 % | 734.7 % | 0.938 % | 1.073 % |
| notest | 0.010 | 0.031 | 24.1 | 30.8 | 91.9 % | 650.9 % | 0.904 % | 1.028 % |
| recurrent | 0.011 | 0.031 | 24.1 | 34.1 | 61.3 % | 173.8 % | 1.010 % | 1.278 % |
| RELAX | 0.007 | 0.034 | 24.8 | 29.4 | 30.8 % | 68.0 % | 0.172 % | 0.202 % |
| REBLUR | 0.005 | 0.025 | 30.0 | 34.7 | 28.9 % | 56.9 % | 0.125 % | 0.146 % |
| raw | 0.024 | 0.027 | 66.2 | 63.7 | 109.6 % | 337.2 % | 30.907 % | 33.031 % |
| area-ref | 0.012 | 0.035 | 12.4 | 18.4 | 23.5 % | 69.6 % | 0.088 % | 0.127 % |
| cguides | 0.010 | 0.036 | 24.0 | 29.6 | 98.1 % | 704.5 % | 0.848 % | 0.940 % |
| cguides-jh | 0.010 | 0.033 | 24.2 | 31.0 | 95.0 % | 704.3 % | 0.890 % | 0.953 % |
| ref | 0.000 | 0.000 | 0.0 | 0.0 | 0.0 % | 0.0 % | 0.000 % | n/a |

Cell step: cells inside one surface only, 6493 of 14231 cells per frame (the count over all cells is `cellAll` in the JSON). Moving camera: the floor is the noise-free input (arm area-ref).
