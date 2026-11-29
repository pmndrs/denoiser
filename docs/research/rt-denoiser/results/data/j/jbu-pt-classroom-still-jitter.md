pt-classroom-still-jitter after the upscaler: 1280x720, 48 frames from 16 (48 with a reference), still camera, ref noise 0.091 rms (cancelled in error and bias; error and bias in display code values of 255, exposure 3.3335). Pixels: edge 28.6 %, flip 23.5 %, rest 71.4 % (flip overlaps edge)

| arm | flicker rest | flicker edge | flicker flip | error rest | error edge | error flip | bias rest | bias edge | same-phase rest | same-phase edge |
|---|---|---|---|---|---|---|---|---|---|---|
| ours | 0.004 | 0.011 | 0.013 | 21.8 | 24.8 | 25.2 | 21.7 | 24.5 | 0.033 | 0.062 |
| jh | 0.003 | 0.010 | 0.011 | 21.8 | 26.1 | 26.3 | 21.8 | 25.8 | 0.033 | 0.066 |
| notest | 0.003 | 0.009 | 0.010 | 21.8 | 26.2 | 26.6 | 21.7 | 25.9 | 0.032 | 0.060 |
| recurrent | 0.003 | 0.008 | 0.009 | 23.1 | 33.0 | 32.7 | 23.1 | 32.6 | 0.049 | 0.077 |
| RELAX | 0.002 | 0.010 | 0.011 | 24.3 | 26.1 | 26.0 | 24.3 | 25.8 | 0.036 | 0.070 |
| REBLUR | 0.002 | 0.008 | 0.009 | 30.3 | 32.4 | 32.0 | 30.4 | 31.8 | 0.043 | 0.090 |
| raw | 0.012 | 0.011 | 0.012 | 72.2 | 69.4 | 67.2 | 69.5 | 68.0 | 0.070 | 0.063 |
| area-ref | 0.004 | 0.009 | 0.010 | 10.3 | 16.3 | 17.7 | 10.2 | 16.5 | 0.013 | 0.027 |
| phase-ref | 0.006 | 0.011 | 0.012 | 8.8 | 13.5 | 14.7 | 8.6 | 13.5 | 0.021 | 0.032 |
| cguides | 0.003 | 0.008 | 0.009 | 21.9 | 27.4 | 28.1 | 21.8 | 27.1 | 0.033 | 0.066 |
| cguides-jh | 0.003 | 0.008 | 0.009 | 21.9 | 27.4 | 28.1 | 21.8 | 27.1 | 0.033 | 0.067 |
| ref | 0.000 | 0.000 | 0.000 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.000 | 0.000 |
