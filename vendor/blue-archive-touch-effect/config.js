import exportedScene from './unity-scene.json' with { type: 'json' };
import { clamp, normalizeUnityCurve, normalizeUnityGradient } from './curves.js';
export const cloneRuntimeValue = (value)=>structuredClone(value);
const freeze = (value)=>{
    if (value && typeof value === 'object' && !Object.isFrozen(value)) {
        Object.freeze(value);
        Object.values(value).forEach(freeze);
    }
    return value;
};
export const unityFxSceneSnapshot = freeze(exportedScene);
const createRuntimeScene = ()=>({
        ...unityFxSceneSnapshot,
        rootTransform: cloneRuntimeValue(unityFxSceneSnapshot.rootTransform),
        camera: cloneRuntimeValue(unityFxSceneSnapshot.camera),
        bloom: cloneRuntimeValue(unityFxSceneSnapshot.bloom),
        particles: cloneRuntimeValue(unityFxSceneSnapshot.particles),
        trail: cloneRuntimeValue(unityFxSceneSnapshot.trail)
    });
export const defaultRebuiltTouchFxConfig = {
    performance: {
        maxFps: 'display',
        pixelRatioCap: 2
    },
    appearance: {
        tint: {
            r: 1,
            g: 1,
            b: 1
        },
        intensity: 1,
        opacity: 1
    },
    layerAppearance: {},
    input: {
        slideDistanceThreshold: 0.005,
        pointerCapture: true
    },
    scene: createRuntimeScene()
};
export const constrainRebuiltTouchFxConfig = (config)=>{
    config.performance.maxFps = config.performance.maxFps === 'display' ? 'display' : Math.max(1, Math.round(Number.isFinite(config.performance.maxFps) ? config.performance.maxFps : 60));
    config.performance.pixelRatioCap = Math.max(0.25, Number.isFinite(config.performance.pixelRatioCap) ? config.performance.pixelRatioCap : 2);
    config.appearance.tint.r = clamp(config.appearance.tint.r, 0, 1);
    config.appearance.tint.g = clamp(config.appearance.tint.g, 0, 1);
    config.appearance.tint.b = clamp(config.appearance.tint.b, 0, 1);
    config.appearance.intensity = Math.max(0, config.appearance.intensity);
    config.appearance.opacity = clamp(config.appearance.opacity, 0, 1);
    Object.values(config.layerAppearance).forEach((appearance)=>{
        appearance.tint.r = clamp(appearance.tint.r, 0, 1);
        appearance.tint.g = clamp(appearance.tint.g, 0, 1);
        appearance.tint.b = clamp(appearance.tint.b, 0, 1);
        appearance.intensity = Math.max(0, appearance.intensity);
        appearance.opacity = clamp(appearance.opacity, 0, 1);
    });
    const normalizeCurve = (curve)=>{
        curve.curveMin = normalizeUnityCurve(curve.curveMin);
        curve.curveMax = normalizeUnityCurve(curve.curveMax);
    };
    const normalizeGradient = (gradient)=>{
        gradient.gradientMin = normalizeUnityGradient(gradient.gradientMin);
        gradient.gradientMax = normalizeUnityGradient(gradient.gradientMax);
    };
    config.input.slideDistanceThreshold = Math.max(0, config.input.slideDistanceThreshold);
    config.scene.bloom.intensity = Math.max(0, config.scene.bloom.intensity);
    config.scene.bloom.threshold = Math.max(0, config.scene.bloom.threshold);
    config.scene.bloom.softKnee = clamp(config.scene.bloom.softKnee, 0, 1);
    config.scene.bloom.clamp = Math.max(0, config.scene.bloom.clamp);
    config.scene.bloom.diffusion = Math.round(clamp(config.scene.bloom.diffusion, 1, 10));
    config.scene.bloom.anamorphicRatio = clamp(config.scene.bloom.anamorphicRatio, -1, 1);
    config.scene.bloom.color.r = Math.max(0, config.scene.bloom.color.r);
    config.scene.bloom.color.g = Math.max(0, config.scene.bloom.color.g);
    config.scene.bloom.color.b = Math.max(0, config.scene.bloom.color.b);
    config.scene.particles.forEach((system)=>{
        system.main.duration = Math.max(0.0001, system.main.duration);
        system.main.simulationSpeed = Math.max(0, system.main.simulationSpeed);
        system.main.maxParticles = Math.max(0, Math.round(system.main.maxParticles));
        system.shape.randomDirectionAmount = clamp(system.shape.randomDirectionAmount, 0, 1);
        system.shape.sphericalDirectionAmount = clamp(system.shape.sphericalDirectionAmount, 0, 1);
        system.textureSheetAnimation.tilesX = Math.max(1, Math.round(system.textureSheetAnimation.tilesX));
        system.textureSheetAnimation.tilesY = Math.max(1, Math.round(system.textureSheetAnimation.tilesY));
        system.textureSheetAnimation.cycleCount = Math.max(0, system.textureSheetAnimation.cycleCount);
        [
            system.main.startDelay,
            system.main.startLifetime,
            system.main.startSpeed,
            system.main.startSize,
            system.main.startRotation,
            system.emission.rateOverTime,
            system.emission.rateOverDistance,
            system.sizeOverLifetime.size,
            system.rotationOverLifetime.z,
            system.textureSheetAnimation.startFrame,
            system.textureSheetAnimation.frameOverTime,
            ...system.customData.vectors
        ].forEach(normalizeCurve);
        normalizeGradient(system.main.startColor);
        normalizeGradient(system.colorOverLifetime.color);
        system.emission.bursts.forEach((burst)=>{
            burst.cycleCount = Math.max(0, Math.round(burst.cycleCount));
            burst.repeatInterval = Math.max(0.0001, burst.repeatInterval);
            burst.probability = clamp(burst.probability, 0, 1);
        });
    });
    const trail = config.scene.trail;
    trail.time = Math.max(0, trail.time);
    trail.widthMultiplier = Math.max(0, trail.widthMultiplier);
    trail.minVertexDistance = Math.max(0, trail.minVertexDistance);
    trail.numCornerVertices = Math.max(0, Math.round(trail.numCornerVertices));
    trail.numCapVertices = Math.max(0, Math.round(trail.numCapVertices));
    trail.widthCurve = normalizeUnityCurve(trail.widthCurve);
    trail.colorGradient = normalizeUnityGradient(trail.colorGradient);
    return config;
};
export const createRebuiltTouchFxConfig = ()=>{
    const config = {
        performance: cloneRuntimeValue(defaultRebuiltTouchFxConfig.performance),
        appearance: cloneRuntimeValue(defaultRebuiltTouchFxConfig.appearance),
        layerAppearance: {},
        input: cloneRuntimeValue(defaultRebuiltTouchFxConfig.input),
        scene: createRuntimeScene()
    };
    return constrainRebuiltTouchFxConfig(config);
};
