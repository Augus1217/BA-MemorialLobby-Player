export const clamp = (value, min, max)=>Math.min(max, Math.max(min, value));
export const clamp01 = (value)=>clamp(value, 0, 1);
const finite = (value, fallback = 0)=>Number.isFinite(value) ? value : fallback;
export const normalizeUnityCurve = (curve)=>{
    const byTime = new Map();
    const source = curve.keys.length ? curve.keys : [
        {
            time: 0,
            value: 1,
            inTangent: 0,
            outTangent: 0,
            inWeight: 1 / 3,
            outWeight: 1 / 3,
            weightedMode: 0
        }
    ];
    source.forEach((key)=>{
        const time = clamp01(finite(key.time));
        byTime.set(time, {
            ...key,
            time,
            value: finite(key.value),
            inTangent: finite(key.inTangent),
            outTangent: finite(key.outTangent),
            inWeight: finite(key.inWeight, 1 / 3),
            outWeight: finite(key.outWeight, 1 / 3),
            weightedMode: Math.round(finite(key.weightedMode))
        });
    });
    return {
        ...curve,
        keys: [
            ...byTime.values()
        ].sort((a, b)=>a.time - b.time)
    };
};
export const normalizeUnityGradient = (gradient)=>{
    const normalizeTimed = (source, fallback)=>{
        const byTime = new Map();
        (source.length ? source : [
            fallback
        ]).forEach((key)=>{
            const time = clamp01(finite(key.time));
            byTime.set(time, {
                ...key,
                time
            });
        });
        return [
            ...byTime.values()
        ].sort((a, b)=>a.time - b.time);
    };
    return {
        ...gradient,
        colors: normalizeTimed(gradient.colors.map((key)=>({
                ...key,
                color: {
                    r: Math.max(0, finite(key.color.r)),
                    g: Math.max(0, finite(key.color.g)),
                    b: Math.max(0, finite(key.color.b)),
                    a: clamp01(finite(key.color.a, 1))
                }
            })), {
            time: 0,
            color: {
                r: 1,
                g: 1,
                b: 1,
                a: 1
            }
        }),
        alphas: normalizeTimed(gradient.alphas.map((key)=>({
                ...key,
                alpha: clamp01(finite(key.alpha, 1))
            })), {
            time: 0,
            alpha: 1
        })
    };
};
export const evaluateUnityCurve = (curve, time)=>{
    const keys = curve.keys;
    if (!keys.length) return 0;
    if (time <= keys[0].time) return keys[0].value;
    if (time >= keys[keys.length - 1].time) return keys[keys.length - 1].value;
    const rightIndex = keys.findIndex((key)=>key.time >= time);
    const left = keys[rightIndex - 1];
    const right = keys[rightIndex];
    const duration = Math.max(right.time - left.time, 1e-6);
    const t = clamp01((time - left.time) / duration);
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * left.value + (t3 - 2 * t2 + t) * duration * left.outTangent + (-2 * t3 + 3 * t2) * right.value + (t3 - t2) * duration * right.inTangent;
};
const integrateSegment = (left, right, from, to)=>{
    const duration = Math.max(right.time - left.time, 1e-6);
    const u0 = clamp01((from - left.time) / duration);
    const u1 = clamp01((to - left.time) / duration);
    const a = 2 * left.value - 2 * right.value + duration * (left.outTangent + right.inTangent);
    const b = -3 * left.value + 3 * right.value - duration * (2 * left.outTangent + right.inTangent);
    const c = duration * left.outTangent;
    const primitive = (u)=>a * u ** 4 / 4 + b * u ** 3 / 3 + c * u ** 2 / 2 + left.value * u;
    return duration * (primitive(u1) - primitive(u0));
};
export const integrateUnityCurve = (curve, from, to)=>{
    if (from === to || !curve.keys.length) return 0;
    if (from > to) return -integrateUnityCurve(curve, to, from);
    const keys = curve.keys;
    let cursor = from;
    let sum = 0;
    if (cursor < keys[0].time) {
        const end = Math.min(to, keys[0].time);
        sum += (end - cursor) * keys[0].value;
        cursor = end;
    }
    for(let index = 0; index < keys.length - 1 && cursor < to; index += 1){
        const left = keys[index];
        const right = keys[index + 1];
        const start = Math.max(cursor, left.time);
        const end = Math.min(to, right.time);
        if (end > start) sum += integrateSegment(left, right, start, end);
        cursor = Math.max(cursor, end);
    }
    if (cursor < to) sum += (to - cursor) * keys[keys.length - 1].value;
    return sum;
};
export const evaluateMinMaxCurve = (curve, time, random01)=>{
    if (curve.mode === 'TwoConstants') return curve.constantMin + (curve.constantMax - curve.constantMin) * random01;
    if (curve.mode === 'Curve') return evaluateUnityCurve(curve.curveMax, time) * curve.multiplier;
    if (curve.mode === 'TwoCurves') {
        const min = evaluateUnityCurve(curve.curveMin, time);
        const max = evaluateUnityCurve(curve.curveMax, time);
        return (min + (max - min) * random01) * curve.multiplier;
    }
    return curve.constant;
};
export const integrateMinMaxCurve = (curve, from, to, random01)=>{
    if (curve.mode === 'Curve') return integrateUnityCurve(curve.curveMax, from, to) * curve.multiplier;
    if (curve.mode === 'TwoCurves') {
        const min = integrateUnityCurve(curve.curveMin, from, to);
        const max = integrateUnityCurve(curve.curveMax, from, to);
        return (min + (max - min) * random01) * curve.multiplier;
    }
    return evaluateMinMaxCurve(curve, from, random01) * (to - from);
};
const evaluateKeys = (keys, time, fixed, mix)=>{
    if (!keys.length) return undefined;
    if (time <= keys[0].time) return keys[0];
    if (time >= keys[keys.length - 1].time) return keys[keys.length - 1];
    const rightIndex = keys.findIndex((key)=>key.time >= time);
    const left = keys[rightIndex - 1];
    const right = keys[rightIndex];
    if (fixed) return left;
    return mix(left, right, (time - left.time) / Math.max(right.time - left.time, 1e-6));
};
export const evaluateUnityGradient = (gradient, time)=>{
    time = clamp01(time);
    const fixed = gradient.mode === 'Fixed';
    const color = evaluateKeys(gradient.colors, time, fixed, (left, right, t)=>({
            time,
            color: {
                r: left.color.r + (right.color.r - left.color.r) * t,
                g: left.color.g + (right.color.g - left.color.g) * t,
                b: left.color.b + (right.color.b - left.color.b) * t,
                a: left.color.a + (right.color.a - left.color.a) * t
            }
        }))?.color ?? {
        r: 1,
        g: 1,
        b: 1,
        a: 1
    };
    const alpha = evaluateKeys(gradient.alphas, time, fixed, (left, right, t)=>({
            time,
            alpha: left.alpha + (right.alpha - left.alpha) * t
        }))?.alpha ?? 1;
    return {
        r: color.r,
        g: color.g,
        b: color.b,
        a: alpha
    };
};
const mixColor = (a, b, t)=>({
        r: a.r + (b.r - a.r) * t,
        g: a.g + (b.g - a.g) * t,
        b: a.b + (b.b - a.b) * t,
        a: a.a + (b.a - a.a) * t
    });
export const evaluateMinMaxGradient = (gradient, time, random01)=>{
    if (gradient.mode === 'TwoColors') return mixColor(gradient.colorMin, gradient.colorMax, random01);
    if (gradient.mode === 'Gradient') return evaluateUnityGradient(gradient.gradientMax, time);
    if (gradient.mode === 'TwoGradients') return mixColor(evaluateUnityGradient(gradient.gradientMin, time), evaluateUnityGradient(gradient.gradientMax, time), random01);
    if (gradient.mode === 'RandomColor') return evaluateUnityGradient(gradient.gradientMax, random01);
    return gradient.color;
};
export const multiplyColor = (a, b)=>({
        r: a.r * b.r,
        g: a.g * b.g,
        b: a.b * b.b,
        a: a.a * b.a
    });
