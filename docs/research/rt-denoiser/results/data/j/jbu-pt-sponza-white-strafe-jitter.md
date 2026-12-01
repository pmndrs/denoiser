pt-sponza-white-strafe-jitter after the upscaler: 1280x720, 48 frames from 16 (8 with a reference), moving camera, ref noise 0.091 rms (cancelled in error and bias; error and bias in display code values of 255, exposure 1.1386). Pixels: edge 21.7 %, rest 78.3 %

| arm | flicker rest | flicker edge | error rest | error edge |
|---|---|---|---|---|
| ours | 0.008 | 0.030 | 10.7 | 19.9 |
| def | 0.010 | 0.033 | 11.1 | 20.7 |
| jg | 0.006 | 0.018 | 11.6 | 24.3 |
| ff | 0.011 | 0.033 | 11.6 | 21.4 |
| jgff | 0.009 | 0.020 | 12.1 | 25.1 |
| jgfn | 0.009 | 0.020 | 12.1 | 25.4 |
| jh | 0.007 | 0.024 | 11.2 | 21.4 |
| notest | 0.007 | 0.022 | 11.2 | 22.1 |
| recurrent | 0.010 | 0.025 | 9.6 | 22.3 |
| RELAX | 0.007 | 0.026 | 9.9 | 20.6 |
| REBLUR | 0.006 | 0.021 | 12.4 | 24.9 |
| raw | 0.006 | 0.005 | 78.2 | 83.0 |
| area-ref | 0.009 | 0.031 | 6.1 | 12.7 |
| cguides | 0.007 | 0.027 | 10.8 | 20.9 |
| cguides-jh | 0.007 | 0.024 | 11.2 | 22.0 |
| ref | 0.000 | 0.000 | 0.0 | 0.0 |
