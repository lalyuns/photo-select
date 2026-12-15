export interface DemoAlbum {
  id: string
  label: string
  files: string[]
  cover: string
}

const jpg = (...names: string[]) => names.map((n) => `DSC0${n}.jpg`)

const BULK = [
  '2370 2371 2372 2373 2374 2375 2376 2377 2378 2379 2380 2381 2382 2383 2384 2385 2386 2387 2388 2389',
  '2390 2391 2392 2393 2394 2395 2396 2397 2398 2399 2400 2401 2402 2403 2404 2405 2406 2407 2408 2409',
  '2410 2411 2412 2413 2414 2415 2416 2417 2418 2419 2420 2424 2425 2433 2434 2435 2436 2437 2438 2439',
  '2440 2441 2442 2443 2446 2447 2448 2449 2450 2451 2452 2453 2454 2455 2456 2457 2458 2459 2460 2461',
  '2462 2463 2464 2465 2466 2467 2468 2469 2470 2471 2472 2473 2474 2475 2476 2477 2478 2479 2480 2481',
  '2482 2483 2484 2485 2486 2487 2488 2489 2490 2491 2494 2495 2496 2497 2498 2499 2500 2501 2502 2503',
].join(' ').split(' ').map((n) => `bulk/DSC0${n}.jpg`)

export const START_COVER = 'DSC03219.jpg'

export const DEMO_ALBUMS: DemoAlbum[] = [
  { id: 'lake', label: '湖邊連拍', files: jpg('2495', '2496', '2497', '2498', '2499', '2500', '2501'), cover: 'DSC02497.jpg' },
  { id: 'queenstown', label: '皇后鎮', files: jpg('3475', '3603', '3667', '3683'), cover: 'DSC03475.jpg' },
  { id: 'fjord', label: '峽灣', files: jpg('1575', '1671', '1783', '2039'), cover: 'DSC01671.jpg' },
  { id: 'bulk', label: '大量照片', files: BULK, cover: 'bulk/DSC02378.jpg' },
  { id: 'farm', label: '牧場', files: jpg('2704', '2720', '3219', '3283'), cover: 'DSC03283.jpg' },
]

export const demoUrl = (file: string) => `${import.meta.env.BASE_URL}demo/${file}`
