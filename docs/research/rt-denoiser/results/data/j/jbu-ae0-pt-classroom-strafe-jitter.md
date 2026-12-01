pt-classroom-strafe-jitter after the upscaler: 1280x720, 48 frames from 16 (8 with a reference), moving camera, ref noise 0.165 rms (cancelled in error and bias; error and bias in display code values of 255, exposure 3.3747). Pixels: edge 28.0 %, rest 72.0 %

| arm | flicker rest | flicker edge | error rest | error edge |
|---|---|---|---|---|
| ours | 0.011 | 0.037 | 23.8 | 28.0 |
| def | 0.008 | 0.034 | 23.4 | 28.0 |
| jg | 0.010 | 0.032 | 23.9 | 30.7 |
| ff | 0.010 | 0.036 | 23.3 | 27.9 |
| jgff | 0.009 | 0.031 | 23.3 | 30.4 |
| jgfn | 0.008 | 0.030 | 23.6 | 31.1 |
| jh | 0.010 | 0.032 | 24.2 | 30.6 |
| notest | 0.010 | 0.031 | 24.1 | 30.8 |
| recurrent | 0.011 | 0.031 | 24.1 | 34.1 |
| RELAX | 0.007 | 0.034 | 24.8 | 29.4 |
| REBLUR | 0.005 | 0.025 | 30.0 | 34.7 |
| raw | 0.024 | 0.027 | 66.2 | 63.7 |
| area-ref | 0.012 | 0.035 | 12.4 | 18.4 |
| cguides | 0.010 | 0.036 | 24.0 | 29.6 |
| cguides-jh | 0.010 | 0.033 | 24.2 | 31.0 |
| ref | 0.000 | 0.000 | 0.0 | 0.0 |
