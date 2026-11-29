pt-sponza-white-still-jitter after the upscaler: 1280x720, 48 frames from 16 (48 with a reference), still camera, ref noise 0.063 rms (cancelled in error and bias; error and bias in display code values of 255, exposure 1.1101). Pixels: edge 22.1 %, flip 14.7 %, rest 77.9 % (flip overlaps edge)

| arm | flicker rest | flicker edge | flicker flip | error rest | error edge | error flip | bias rest | bias edge | same-phase rest | same-phase edge |
|---|---|---|---|---|---|---|---|---|---|---|
| ours | 0.004 | 0.011 | 0.012 | 9.6 | 18.7 | 20.0 | 9.4 | 18.5 | 0.030 | 0.073 |
| jg | 0.003 | 0.007 | 0.007 | 9.8 | 20.1 | 21.2 | 9.6 | 20.0 | 0.027 | 0.064 |
| jh | 0.003 | 0.009 | 0.010 | 9.7 | 19.0 | 20.0 | 9.5 | 18.8 | 0.029 | 0.072 |
| notest | 0.003 | 0.007 | 0.008 | 9.8 | 19.4 | 20.6 | 9.5 | 19.3 | 0.029 | 0.065 |
| recurrent | 0.005 | 0.008 | 0.008 | 8.7 | 21.5 | 23.2 | 8.3 | 21.5 | 0.044 | 0.063 |
| RELAX | 0.004 | 0.009 | 0.010 | 8.8 | 19.0 | 20.4 | 8.7 | 19.0 | 0.037 | 0.071 |
| REBLUR | 0.004 | 0.008 | 0.009 | 11.8 | 24.2 | 25.6 | 11.7 | 23.9 | 0.052 | 0.103 |
| raw | 0.006 | 0.004 | 0.004 | 77.6 | 82.5 | 84.0 | 77.1 | 81.8 | 0.023 | 0.019 |
| area-ref | 0.002 | 0.007 | 0.008 | 4.4 | 11.5 | 13.2 | 4.4 | 11.6 | 0.007 | 0.025 |
| phase-ref | 0.004 | 0.009 | 0.010 | 5.3 | 10.5 | 11.8 | 5.2 | 10.5 | 0.018 | 0.033 |
| cguides | 0.003 | 0.007 | 0.008 | 9.8 | 20.1 | 21.4 | 9.6 | 20.0 | 0.029 | 0.071 |
| cguides-jh | 0.003 | 0.007 | 0.008 | 9.8 | 20.1 | 21.4 | 9.6 | 20.0 | 0.029 | 0.071 |
| ref | 0.000 | 0.000 | 0.000 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.000 | 0.000 |
