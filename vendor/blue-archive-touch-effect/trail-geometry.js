import { evaluateUnityCurve, evaluateUnityGradient } from './curves.js';
export const buildUnityTrailMesh = (source, head, data)=>{
    const ordered = [
        ...source
    ];
    const last = ordered[ordered.length - 1];
    if (!last || last.x !== head.x || last.y !== head.y) ordered.push(head);
    ordered.reverse();
    if (ordered.length < 2) return {
        position: new Float32Array(),
        uv: new Float32Array(),
        color: new Float32Array(),
        index: new Uint16Array()
    };
    const cumulative = [
        0
    ];
    for(let index = 1; index < ordered.length; index += 1)cumulative.push(cumulative[index - 1] + Math.hypot(ordered[index].x - ordered[index - 1].x, ordered[index].y - ordered[index - 1].y));
    const total = Math.max(cumulative[cumulative.length - 1], 1e-6);
    const vertices = [];
    const indices = [];
    const sides = [];
    const colorAt = (along)=>{
        const color = evaluateUnityGradient(data.colorGradient, along);
        return [
            color.r,
            color.g,
            color.b,
            color.a
        ];
    };
    const add = (x, y, u, v, color)=>{
        vertices.push({
            x,
            y,
            u,
            v,
            color
        });
        return vertices.length - 1;
    };
    for(let index = 0; index < ordered.length; index += 1){
        const previous = ordered[Math.max(0, index - 1)];
        const next = ordered[Math.min(ordered.length - 1, index + 1)];
        let dx = next.x - previous.x;
        let dy = next.y - previous.y;
        const length = Math.hypot(dx, dy) || 1;
        dx /= length;
        dy /= length;
        const along = cumulative[index] / total;
        const halfWidth = data.widthMultiplier * Math.max(0, evaluateUnityCurve(data.widthCurve, along)) * 0.5;
        const nx = -dy * halfWidth;
        const ny = dx * halfWidth;
        const color = colorAt(along);
        sides.push([
            add(ordered[index].x + nx, ordered[index].y + ny, along, 0, color),
            add(ordered[index].x - nx, ordered[index].y - ny, along, 1, color)
        ]);
    }
    for(let index = 0; index < sides.length - 1; index += 1){
        const [a, b] = sides[index];
        const [c, d] = sides[index + 1];
        indices.push(a, b, c, c, b, d);
    }
    for(let index = 1; index < ordered.length - 1 && data.numCornerVertices > 0; index += 1){
        const prev = ordered[index - 1];
        const point = ordered[index];
        const next = ordered[index + 1];
        const ax = point.x - prev.x;
        const ay = point.y - prev.y;
        const bx = next.x - point.x;
        const by = next.y - point.y;
        const turn = ax * by - ay * bx;
        if (Math.abs(turn) < 1e-8) continue;
        const along = cumulative[index] / total;
        const halfWidth = data.widthMultiplier * Math.max(0, evaluateUnityCurve(data.widthCurve, along)) * 0.5;
        const angleA = Math.atan2(ay, ax) + (turn > 0 ? Math.PI / 2 : -Math.PI / 2);
        let angleB = Math.atan2(by, bx) + (turn > 0 ? Math.PI / 2 : -Math.PI / 2);
        if (turn > 0 && angleB < angleA) angleB += Math.PI * 2;
        if (turn < 0 && angleB > angleA) angleB -= Math.PI * 2;
        const color = colorAt(along);
        const center = add(point.x, point.y, along, 0.5, color);
        let previousArc = add(point.x + Math.cos(angleA) * halfWidth, point.y + Math.sin(angleA) * halfWidth, along, turn > 0 ? 0 : 1, color);
        for(let step = 1; step <= data.numCornerVertices + 1; step += 1){
            const angle = angleA + (angleB - angleA) * step / (data.numCornerVertices + 1);
            const arc = add(point.x + Math.cos(angle) * halfWidth, point.y + Math.sin(angle) * halfWidth, along, turn > 0 ? 0 : 1, color);
            indices.push(center, previousArc, arc);
            previousArc = arc;
        }
    }
    if (data.numCapVertices > 0) {
        for (const endpoint of [
            0,
            ordered.length - 1
        ]){
            const adjacent = endpoint === 0 ? ordered[1] : ordered[ordered.length - 2];
            const point = ordered[endpoint];
            let direction = Math.atan2(point.y - adjacent.y, point.x - adjacent.x);
            if (endpoint === ordered.length - 1) direction += Math.PI;
            const along = cumulative[endpoint] / total;
            const halfWidth = data.widthMultiplier * Math.max(0, evaluateUnityCurve(data.widthCurve, along)) * 0.5;
            const color = colorAt(along);
            const center = add(point.x, point.y, along, 0.5, color);
            let previousArc = add(point.x + Math.cos(direction - Math.PI / 2) * halfWidth, point.y + Math.sin(direction - Math.PI / 2) * halfWidth, along, 0, color);
            for(let step = 1; step <= data.numCapVertices + 1; step += 1){
                const angle = direction - Math.PI / 2 + Math.PI * step / (data.numCapVertices + 1);
                const arc = add(point.x + Math.cos(angle) * halfWidth, point.y + Math.sin(angle) * halfWidth, along, 1, color);
                indices.push(center, previousArc, arc);
                previousArc = arc;
            }
        }
    }
    const position = new Float32Array(vertices.length * 2);
    const uv = new Float32Array(vertices.length * 2);
    const color = new Float32Array(vertices.length * 4);
    vertices.forEach((vertex, index)=>{
        position.set([
            vertex.x,
            vertex.y
        ], index * 2);
        uv.set([
            vertex.u,
            vertex.v
        ], index * 2);
        color.set(vertex.color, index * 4);
    });
    const IndexArray = vertices.length > 65535 ? Uint32Array : Uint16Array;
    return {
        position,
        uv,
        color,
        index: new IndexArray(indices)
    };
};
