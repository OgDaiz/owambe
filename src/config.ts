// All the gameplay tuning in one place, so balance changes never mean hunting through code.
export const CFG = {
  roundTime: 90,
  bounds: { minX: -17.2, maxX: 17.2, minZ: -21.5, maxZ: 21.5 },

  player: { speed: 6.2, tiptoe: 2.8, accel: 15, radius: 0.42 },

  // The plate is a damped spring: moving fast or turning hard makes the food slide.
  plate: {
    stiffness: 30,
    damping: 4.5,
    gain: 0.022, // how much tilt you get per m/s² of acceleration (tuned: empty plate forgives, 4+ snacks demand tiptoe)
    spillAt: 0.6, // radians of tilt before the jollof hits the floor
    snackGain: 0.12, // each extra snack makes the plate this much wobblier
    snackDamping: 0.08,
    maxSnacks: 6,
  },

  aunty: { count: 3, wanderSpeed: 1.6, chaseSpeed: 3.7, sight: 5.5, catchDist: 0.85, holdTime: 2.6, cooldown: 7, immunity: 2.5 },

  danceFloor: { radius: 7.2, dancers: 16 },

  spray: { wad: 20, cooldown: 0.22, points: 40 },

  snack: { count: 7, points: 60 },

  delivery: { base: 150, streakBonus: 0.25, zone: 2.6 },
  buffetZone: 2.4,
};
