pt-sponza-white-strafe-jitter after the upscaler: 1280x720, 48 frames from 16 (8 with a reference), moving camera, ref noise 0.091 rms (cancelled in error and bias; error and bias in display code values of 255, exposure 1.1386). Pixels: edge 21.7 %, rest 78.3 %

| arm | flicker rest | flicker edge | error rest | error edge |
|---|---|---|---|---|
| ours | 0.006 | 0.029 | 10.7 | 19.6 |
| def | 0.005 | 0.029 | 10.9 | 19.9 |
| jg | 0.005 | 0.016 | 11.6 | 24.4 |
| ff | 0.006 | 0.029 | 11.5 | 20.6 |
| jgff | 0.005 | 0.017 | 11.8 | 24.4 |
| jgfn | 0.004 | 0.016 | 11.8 | 24.6 |
| jh | 0.006 | 0.024 | 11.2 | 21.6 |
| notest | 0.006 | 0.021 | 11.2 | 22.4 |
| recurrent | 0.008 | 0.024 | 9.6 | 21.8 |
| RELAX | 0.004 | 0.025 | 10.0 | 20.8 |
| REBLUR | 0.004 | 0.019 | 12.3 | 24.5 |
| raw | 0.024 | 0.021 | 69.3 | 70.7 |
| area-ref | 0.009 | 0.030 | 6.3 | 13.9 |
| cguides | 0.006 | 0.026 | 10.9 | 21.0 |
| cguides-jh | 0.006 | 0.023 | 11.2 | 22.2 |
| ref | 0.000 | 0.000 | 0.0 | 0.0 |
