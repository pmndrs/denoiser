pt-classroom-strafe-jitter after the upscaler: 1280x720, 48 frames from 16 (8 with a reference), moving camera, ref noise 0.165 rms (cancelled in error and bias; error and bias in display code values of 255, exposure 3.3747). Pixels: edge 28.0 %, rest 72.0 %

| arm | flicker rest | flicker edge | error rest | error edge |
|---|---|---|---|---|
| ours | 0.011 | 0.038 | 23.7 | 28.2 |
| def | 0.008 | 0.036 | 23.4 | 28.3 |
| jg | 0.010 | 0.034 | 23.8 | 30.7 |
| ff | 0.010 | 0.037 | 23.3 | 28.3 |
| jgff | 0.009 | 0.033 | 23.3 | 30.5 |
| jgfn | 0.008 | 0.032 | 23.5 | 31.1 |
| jh | 0.011 | 0.034 | 24.2 | 30.5 |
| notest | 0.010 | 0.033 | 24.1 | 30.7 |
| recurrent | 0.011 | 0.033 | 24.0 | 34.1 |
| RELAX | 0.008 | 0.035 | 24.8 | 29.5 |
| REBLUR | 0.005 | 0.026 | 30.0 | 34.8 |
| raw | 0.015 | 0.017 | 73.2 | 70.8 |
| area-ref | 0.012 | 0.037 | 12.2 | 18.0 |
| cguides | 0.011 | 0.038 | 23.9 | 29.6 |
| cguides-jh | 0.010 | 0.035 | 24.2 | 30.9 |
| ref | 0.000 | 0.000 | 0.0 | 0.0 |
