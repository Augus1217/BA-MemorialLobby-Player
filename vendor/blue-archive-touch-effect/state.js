import { evaluateMinMaxCurve, evaluateMinMaxGradient, integrateMinMaxCurve, multiplyColor } from './curves.js';
export const createFxStore = ()=>({
        gestures: [],
        nextId: 1
    });
const randomSphere = (random)=>{
    const z = random() * 2 - 1;
    const angle = random() * Math.PI * 2;
    const radius = Math.sqrt(Math.max(0, 1 - z * z));
    return [
        Math.cos(angle) * radius,
        Math.sin(angle) * radius,
        z
    ];
};
const normalizedLerpDirection = (from, to, amount)=>{
    const direction = [
        from[0] + (to[0] - from[0]) * amount,
        from[1] + (to[1] - from[1]) * amount,
        from[2] + (to[2] - from[2]) * amount
    ];
    const length = Math.hypot(...direction) || 1;
    return [
        direction[0] / length,
        direction[1] / length,
        direction[2] / length
    ];
};
const sampleShape = (system, root, random)=>{
    const shape = system.shape;
    const transformScale = system.main.scalingMode === 'Shape' ? 1 : system.transform.scale.x;
    let local = [
        shape.position.x,
        shape.position.y,
        shape.position.z
    ];
    let direction = [
        0,
        0,
        1
    ];
    let sphericalDirection = [
        0,
        0,
        1
    ];
    if (shape.enabled && shape.shapeType === 'Circle') {
        const angle = random() * Math.PI * 2;
        local = [
            shape.position.x + Math.cos(angle) * shape.scale.x,
            shape.position.y + Math.sin(angle) * shape.scale.y,
            shape.position.z
        ];
        direction = [
            Math.cos(angle),
            Math.sin(angle),
            0
        ];
        sphericalDirection = direction;
    }
    if (shape.randomDirectionAmount > 0) direction = normalizedLerpDirection(direction, randomSphere(random), shape.randomDirectionAmount);
    if (shape.sphericalDirectionAmount > 0) direction = normalizedLerpDirection(direction, sphericalDirection, shape.sphericalDirectionAmount);
    return {
        position: [
            root[0] + system.transform.position.x + local[0] * transformScale,
            root[1] + system.transform.position.y + local[1] * transformScale,
            root[2] + system.transform.position.z + local[2] * transformScale
        ],
        direction
    };
};
const spawnParticle = (instance, root, time, random)=>{
    if (instance.particles.length >= instance.data.main.maxParticles) return false;
    const system = instance.data;
    const normalizedSystemTime = system.main.duration > 0 ? (time - instance.startTime - instance.startDelay) / system.main.duration % 1 : 0;
    const shape = sampleShape(system, root, random);
    const lifetime = Math.max(0.0001, evaluateMinMaxCurve(system.main.startLifetime, normalizedSystemTime, random()));
    const scale = system.main.scalingMode === 'Local' ? system.transform.scale.x : 1;
    const speed = evaluateMinMaxCurve(system.main.startSpeed, normalizedSystemTime, random()) * scale;
    const localPosition = system.main.simulationSpace === 'World' ? shape.position : [
        shape.position[0] - root[0],
        shape.position[1] - root[1],
        shape.position[2] - root[2]
    ];
    instance.particles.push({
        position: localPosition,
        velocity: [
            shape.direction[0] * speed,
            shape.direction[1] * speed,
            shape.direction[2] * speed
        ],
        startTime: time,
        lifetime,
        startSize: evaluateMinMaxCurve(system.main.startSize, normalizedSystemTime, random()) * scale,
        startRotation: evaluateMinMaxCurve(system.main.startRotation, normalizedSystemTime, random()),
        startColor: evaluateMinMaxGradient(system.main.startColor, normalizedSystemTime, random()),
        sizeRandom: random(),
        rotationRandom: random(),
        colorRandom: random(),
        frameRandom: random(),
        startFrame: system.textureSheetAnimation.enabled ? evaluateMinMaxCurve(system.textureSheetAnimation.startFrame, normalizedSystemTime, random()) : 0,
        customRandom: Array.from({
            length: Math.max(4, system.customData.componentCount)
        }, ()=>random())
    });
    return true;
};
const emitCount = (instance, root, time, count, random)=>{
    let emitted = 0;
    for(let index = 0; index < count; index += 1)if (spawnParticle(instance, root, time, random)) emitted += 1;
    return emitted;
};
const relativeSimulationTime = (instance, time)=>Math.max(0, time - instance.startTime - instance.startDelay) * instance.data.main.simulationSpeed;
const processBursts = (instance, root, from, to, random)=>{
    const system = instance.data;
    if (!system.emission.enabled || !instance.emitting) return;
    const duration = Math.max(system.main.duration, 0.0001);
    const maxLoop = system.main.loop ? Math.floor(to / duration) : 0;
    for(let loop = 0; loop <= maxLoop; loop += 1){
        if (!system.main.loop && loop > 0) break;
        for(let burstIndex = 0; burstIndex < system.emission.bursts.length; burstIndex += 1){
            const burst = system.emission.bursts[burstIndex];
            for(let cycle = 0; cycle < burst.cycleCount; cycle += 1){
                const at = loop * duration + burst.time + cycle * burst.repeatInterval;
                const key = `${loop}:${burstIndex}:${cycle}`;
                if (at < from - 1e-7 || at > to + 1e-7 || instance.emittedBurstCycles.has(key)) continue;
                instance.emittedBurstCycles.add(key);
                if (random() <= burst.probability) {
                    const count = Math.max(0, Math.floor(evaluateMinMaxCurve(burst.count, at / duration, random()) + 1e-6));
                    emitCount(instance, root, instance.startTime + instance.startDelay + at / system.main.simulationSpeed, count, random);
                }
            }
        }
    }
};
const processRateOverTime = (instance, root, from, to, random)=>{
    if (!instance.emitting || !instance.data.emission.enabled || to <= from) return;
    const system = instance.data;
    const duration = Math.max(system.main.duration, 0.0001);
    const normalized = (from + to) * 0.5 / duration % 1;
    const rate = Math.max(0, evaluateMinMaxCurve(system.emission.rateOverTime, normalized, random()));
    instance.rateAccumulator += rate * (to - from);
    const count = Math.floor(instance.rateAccumulator);
    if (count <= 0) return;
    instance.rateAccumulator -= count;
    for(let index = 0; index < count; index += 1){
        const progress = (index + 1) / count;
        const simulationAt = from + (to - from) * progress;
        emitCount(instance, root, instance.startTime + instance.startDelay + simulationAt / system.main.simulationSpeed, 1, random);
    }
};
export const updateParticleSystem = (instance, root, time, random)=>{
    const from = relativeSimulationTime(instance, instance.lastUpdateTime);
    const to = relativeSimulationTime(instance, time);
    const duration = instance.data.main.duration;
    const emissionEnd = instance.data.main.loop ? to : Math.min(to, duration);
    const emissionStart = instance.data.main.loop ? from : Math.min(from, duration);
    processBursts(instance, root, emissionStart, emissionEnd, random);
    processRateOverTime(instance, root, emissionStart, emissionEnd, random);
    if (!instance.data.main.loop && to >= duration) instance.emitting = false;
    instance.particles = instance.particles.filter((particle)=>(time - particle.startTime) * instance.data.main.simulationSpeed <= particle.lifetime + 1e-7);
    instance.playing = instance.emitting || instance.particles.length > 0;
    instance.lastUpdateTime = time;
    instance.position = [
        ...root
    ];
};
export const createParticleSystemInstance = (data, root, time, random)=>{
    const instance = {
        data,
        particles: [],
        startTime: time,
        lastUpdateTime: time,
        startDelay: Math.max(0, evaluateMinMaxCurve(data.main.startDelay, 0, random())),
        emitting: true,
        playing: true,
        rateAccumulator: 0,
        distanceAccumulator: 0,
        emittedBurstCycles: new Set(),
        position: [
            ...root
        ]
    };
    updateParticleSystem(instance, root, time, random);
    return instance;
};
const emitDistance = (system, from, to, fromTime, toTime, random)=>{
    if (!system.emitting || !system.data.emission.enabled) return;
    const distance = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
    if (distance <= 0) return;
    const normalized = relativeSimulationTime(system, toTime) / Math.max(system.data.main.duration, 0.0001) % 1;
    const rate = Math.max(0, evaluateMinMaxCurve(system.data.emission.rateOverDistance, normalized, random()));
    if (rate <= 0) return;
    const interval = 1 / rate;
    let cursor = interval - system.distanceAccumulator;
    while(cursor <= distance + 1e-9){
        const t = cursor / distance;
        emitCount(system, [
            from[0] + (to[0] - from[0]) * t,
            from[1] + (to[1] - from[1]) * t,
            from[2] + (to[2] - from[2]) * t
        ], fromTime + Math.max(0, toTime - fromTime) * t, 1, random);
        cursor += interval;
    }
    system.distanceAccumulator = (system.distanceAccumulator + distance) % interval;
};
export const beginFxGesture = (store, config, time, pointerId, x, y, random)=>{
    const root = [
        x,
        y,
        0
    ];
    const head = {
        x,
        y,
        z: 0,
        time,
        distance: 0
    };
    const gesture = {
        id: store.nextId++,
        pointerId,
        position: [
            ...root
        ],
        origin: [
            ...root
        ],
        startTime: time,
        lastMoveTime: time,
        appending: pointerId !== null,
        moved: false,
        totalDistance: 0,
        particleSystems: config.scene.particles.map((system)=>createParticleSystemInstance(system, root, time, random)),
        trail: pointerId === null ? [] : [
            {
                ...head
            }
        ],
        trailHead: head
    };
    if (pointerId === null) gesture.particleSystems.forEach((system)=>{
        system.emitting = false;
    });
    store.gestures.push(gesture);
    return gesture;
};
export const findAppendingGesture = (store, pointerId)=>[
        ...store.gestures
    ].reverse().find((gesture)=>gesture.pointerId === pointerId && gesture.appending);
export const appendFxGesture = (store, config, time, pointerId, x, y, random)=>{
    const gesture = findAppendingGesture(store, pointerId);
    if (!gesture) return false;
    const from = [
        ...gesture.position
    ];
    const to = [
        x,
        y,
        0
    ];
    const distance = Math.hypot(x - from[0], y - from[1]);
    const fromTime = gesture.lastMoveTime;
    gesture.lastMoveTime = Math.max(fromTime, time);
    if (distance <= 0) return false;
    gesture.totalDistance += distance;
    gesture.position = to;
    const crossedThreshold = !gesture.moved && Math.hypot(x - gesture.origin[0], y - gesture.origin[1]) >= config.input.slideDistanceThreshold;
    gesture.moved ||= crossedThreshold;
    if (!gesture.moved) return false;
    const emissionFrom = crossedThreshold ? [
        ...gesture.origin
    ] : from;
    const emissionFromTime = crossedThreshold ? gesture.startTime : fromTime;
    gesture.particleSystems.forEach((system)=>emitDistance(system, emissionFrom, to, emissionFromTime, gesture.lastMoveTime, random));
    gesture.trailHead = {
        x,
        y,
        z: 0,
        time,
        distance: gesture.totalDistance
    };
    const last = gesture.trail[gesture.trail.length - 1];
    if (!last || Math.hypot(x - last.x, y - last.y) >= config.scene.trail.minVertexDistance) gesture.trail.push({
        ...gesture.trailHead
    });
    return true;
};
export const endFxGesture = (store, pointerId)=>{
    const gesture = findAppendingGesture(store, pointerId);
    if (!gesture) return;
    gesture.appending = false;
    gesture.particleSystems.forEach((system)=>{
        system.emitting = false;
    });
};
export const endAllFxGestures = (store)=>store.gestures.forEach((gesture)=>{
        gesture.appending = false;
        gesture.particleSystems.forEach((system)=>{
            system.emitting = false;
        });
    });
export const updateFxStore = (store, config, time, random)=>{
    for (const gesture of store.gestures){
        gesture.particleSystems.forEach((system)=>updateParticleSystem(system, gesture.position, time, random));
        gesture.trail = gesture.trail.filter((point)=>time - point.time <= config.scene.trail.time);
    }
    store.gestures = store.gestures.filter((gesture)=>gesture.appending || gesture.particleSystems.some((system)=>system.playing) || gesture.trail.length > 0);
};
export const hasVisibleFx = (store)=>store.gestures.some((gesture)=>gesture.particleSystems.some((system)=>system.particles.length > 0) || gesture.moved && gesture.trail.length > 1);
export const shiftFxStoreTime = (store, seconds)=>{
    if (seconds <= 0) return;
    store.gestures.forEach((gesture)=>{
        gesture.startTime += seconds;
        gesture.lastMoveTime += seconds;
        gesture.trailHead.time += seconds;
        gesture.trail.forEach((point)=>{
            point.time += seconds;
        });
        gesture.particleSystems.forEach((system)=>{
            system.startTime += seconds;
            system.lastUpdateTime += seconds;
            system.particles.forEach((particle)=>{
                particle.startTime += seconds;
            });
        });
    });
};
export const evaluateParticle = (system, particle, root, time)=>{
    const data = system.data;
    const age = Math.max(0, (time - particle.startTime) * data.main.simulationSpeed);
    const progress = Math.min(1, age / particle.lifetime);
    const origin = data.main.simulationSpace === 'World' ? particle.position : [
        root[0] + particle.position[0],
        root[1] + particle.position[1],
        root[2] + particle.position[2]
    ];
    const size = particle.startSize * (data.sizeOverLifetime.enabled ? evaluateMinMaxCurve(data.sizeOverLifetime.size, progress, particle.sizeRandom) : 1);
    const rotation = particle.startRotation + (data.rotationOverLifetime.enabled ? particle.lifetime * integrateMinMaxCurve(data.rotationOverLifetime.z, 0, progress, particle.rotationRandom) : 0);
    const lifetimeColor = data.colorOverLifetime.enabled ? evaluateMinMaxGradient(data.colorOverLifetime.color, progress, particle.colorRandom) : {
        r: 1,
        g: 1,
        b: 1,
        a: 1
    };
    const frame = data.textureSheetAnimation.enabled ? Math.floor(((particle.startFrame + evaluateMinMaxCurve(data.textureSheetAnimation.frameOverTime, progress, particle.frameRandom) * data.textureSheetAnimation.cycleCount) % 1 + 1) % 1 * data.textureSheetAnimation.tilesX * data.textureSheetAnimation.tilesY) : 0;
    return {
        position: [
            origin[0] + particle.velocity[0] * age,
            origin[1] + particle.velocity[1] * age,
            origin[2] + particle.velocity[2] * age
        ],
        progress,
        size,
        rotation,
        color: multiplyColor(particle.startColor, lifetimeColor),
        frame,
        custom: data.customData.enabled ? data.customData.vectors.map((curve, index)=>evaluateMinMaxCurve(curve, progress, particle.customRandom[index])) : [
            0,
            0,
            0,
            0
        ]
    };
};
export const clientToWorld = (clientX, clientY, rect, orthoSize = 0.5)=>({
        x: (clientX - rect.left - rect.width * 0.5) * 2 * orthoSize / Math.max(rect.height, 1),
        y: (rect.height * 0.5 - (clientY - rect.top)) * 2 * orthoSize / Math.max(rect.height, 1)
    });
export const localToWorld = (x, y, width, height, orthoSize = 0.5)=>({
        x: (x - width * 0.5) * 2 * orthoSize / Math.max(height, 1),
        y: (height * 0.5 - y) * 2 * orthoSize / Math.max(height, 1)
    });
