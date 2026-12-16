
## energy-ours-denoised-hero
| region | glossy px | lobe1-ffx: kept, denoised std/mean, raw mean | lobe1-keep: kept, denoised std/mean, raw mean | lobe0-ffx: kept, denoised std/mean, raw mean | lobe0-keep: kept, denoised std/mean, raw mean
| door | 6800 | 86.0%, 0.004, 0.8031 | 94.5%, 0.010, 0.8034 | 78.7%, 0.006, 0.7432 | 91.3%, 0.025, 0.7462
| skirt | 4200 | 75.9%, 0.007, 0.8694 | 96.6%, 0.013, 0.8691 | 47.3%, 0.011, 0.6410 | 79.3%, 0.062, 0.6340
| wheel refl. front | 6375 | 38.7%, 0.015, 0.1625 | 93.9%, 0.060, 0.1613 | 38.8%, 0.015, 0.1616 | 93.7%, 0.061, 0.1608
| wheel refl. rear | 7200 | 49.7%, 0.014, 0.4417 | 98.9%, 0.031, 0.4426 | 49.6%, 0.014, 0.4433 | 98.8%, 0.033, 0.4433
| whole frame | 653515 | 97.5%, 0.001, 1.4337 | 99.4%, 0.001, 1.4338 | 96.7%, 0.001, 1.4316 | 99.1%, 0.002, 1.4315

## energy-ours-rt-hero
| region | glossy px | lobe1-ffx: kept, denoised std/mean, raw mean | lobe1-keep: kept, denoised std/mean, raw mean | lobe0-ffx: kept, denoised std/mean, raw mean | lobe0-keep: kept, denoised std/mean, raw mean
| door | 6800 | 83.7%, 0.006, 0.7619 | 95.9%, 0.011, 0.7625 | 62.7%, 0.013, 0.5594 | 90.3%, 0.042, 0.5613
| skirt | 4200 | 76.0%, 0.009, 0.8383 | 97.6%, 0.015, 0.8391 | 43.7%, 0.013, 0.5923 | 76.9%, 0.072, 0.5857
| wheel refl. front | 6375 | 35.3%, 0.017, 0.1674 | 93.8%, 0.061, 0.1660 | 35.6%, 0.017, 0.1663 | 93.5%, 0.062, 0.1658
| wheel refl. rear | 7200 | 39.5%, 0.015, 0.3580 | 98.0%, 0.038, 0.3587 | 39.3%, 0.015, 0.3592 | 97.9%, 0.039, 0.3594
| whole frame | 653515 | 97.2%, 0.001, 1.3766 | 99.6%, 0.001, 1.3766 | 96.2%, 0.001, 1.3689 | 99.2%, 0.002, 1.3688

## measure-ours-denoised-hero
| region | lobe1-ffx: MAD, mean diff | lobe1-keep: MAD, mean diff | lobe0-ffx: MAD, mean diff | lobe0-keep: MAD, mean diff
| door | 21.0, -6.6 | 20.4, -4.5 | 25.7, -15.5 | 22.8, -11.1
| skirt | 8.9, -7.8 | 6.4, -0.1 | 31.8, -31.2 | 23.4, -22.7
| wheel refl. front | 31.1, 19.5 | 38.0, 31.1 | 31.3, 19.6 | 37.5, 30.4
| wheel refl. rear | 47.7, 28.8 | 55.7, 46.3 | 47.9, 29.0 | 54.7, 45.2
{"lobe1-ffx":{"mad":16.11,"psnr":16.44,"bias":16.11,"std":0.08,"p99":1.22,"orbit":0.24},"lobe1-keep":{"mad":16.28,"psnr":16.36,"bias":16.28,"std":0.1,"p99":1.55,"orbit":0.27},"lobe0-ffx":{"mad":16.68,"psnr":16.36,"bias":16.68,"std":0.08,"p99":1.28,"orbit":0.24},"lobe0-keep":{"mad":16.41,"psnr":16.35,"bias":16.4,"std":0.15,"p99":2.67,"orbit":0.31}}

## measure-ours-rt-hero
| region | lobe1-ffx: MAD, mean diff | lobe1-keep: MAD, mean diff | lobe0-ffx: MAD, mean diff | lobe0-keep: MAD, mean diff
| door | 22.0, -10.8 | 20.8, -6.8 | 38.9, -35.3 | 30.3, -25.9
| skirt | 9.5, -8.5 | 6.6, -0.4 | 33.2, -32.8 | 25.2, -24.6
| wheel refl. front | 28.7, 17.2 | 36.0, 29.6 | 28.8, 17.3 | 35.5, 29.1
| wheel refl. rear | 35.7, 14.0 | 41.2, 29.7 | 35.8, 14.1 | 40.3, 28.4
{"lobe1-ffx":{"mad":11.64,"psnr":19.86,"bias":11.64,"std":0.08,"p99":1.29,"orbit":0.27},"lobe1-keep":{"mad":11.82,"psnr":19.64,"bias":11.82,"std":0.11,"p99":1.68,"orbit":0.29},"lobe0-ffx":{"mad":12.59,"psnr":19.46,"bias":12.59,"std":0.09,"p99":1.36,"orbit":0.27},"lobe0-keep":{"mad":12.09,"psnr":19.57,"bias":12.09,"std":0.18,"p99":3.13,"orbit":0.34}}
