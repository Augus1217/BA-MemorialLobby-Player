import { clamp } from './curves.js';
export const gammaToLinear = (value)=>value <= 0.04045 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
export const computeBloomLayout = (screenWidth, screenHeight, config)=>{
    const ratio = clamp(config.anamorphicRatio, -1, 1);
    const width = Math.max(1, Math.floor(screenWidth / (2 + Math.min(ratio, 0))));
    const height = Math.max(1, Math.floor(screenHeight / (2 - Math.max(ratio, 0))));
    const logs = Math.log2(Math.max(width, height)) + Math.min(config.diffusion, 10) - 10;
    const logsInt = Math.floor(logs);
    return {
        width,
        height,
        iterations: Math.max(1, Math.min(16, logsInt)),
        sampleScale: 0.5 + logs - logsInt
    };
};
export const computeThresholdVector = (threshold, softKnee)=>{
    const linearThreshold = gammaToLinear(Math.max(0, threshold));
    const knee = linearThreshold * clamp(softKnee, 0, 1) + 1e-5;
    return [
        linearThreshold,
        linearThreshold - knee,
        knee * 2,
        0.25 / knee
    ];
};
export const computeFinalBloomIntensity = (intensity)=>Math.pow(2, Math.max(0, intensity) / 10) - 1;
