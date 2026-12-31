import { coalescedPointerEvents, pointerEventTimeSeconds } from './pointer-events.js';
export const createPointerInputController = (options)=>{
    const captured = new Set();
    let enabled = true;
    const release = (pointerId)=>{
        captured.delete(pointerId);
        try {
            if (options.target.hasPointerCapture(pointerId)) options.target.releasePointerCapture(pointerId);
        } catch  {}
    };
    const releaseAll = ()=>[
            ...captured
        ].forEach(release);
    const end = (pointerId)=>{
        options.end(pointerId);
        release(pointerId);
    };
    const pointerDown = (event)=>{
        if (!enabled || event.button !== 0) return;
        const began = options.begin(event.pointerId, event.clientX, event.clientY, pointerEventTimeSeconds(event, options.now));
        if (!began || !options.getPointerCapture()) return;
        try {
            options.target.setPointerCapture(event.pointerId);
            captured.add(event.pointerId);
        } catch  {}
    };
    const pointerMove = (event)=>{
        if (!enabled) return;
        if ((event.pointerType === 'mouse' || event.pointerType === 'pen') && event.buttons === 0) {
            end(event.pointerId);
            return;
        }
        coalescedPointerEvents(event).forEach((entry)=>options.move(event.pointerId, entry.clientX, entry.clientY, pointerEventTimeSeconds(entry, options.now)));
    };
    const pointerEnd = (event)=>end(event.pointerId);
    const pointerLeave = (event)=>{
        if (!captured.has(event.pointerId)) end(event.pointerId);
    };
    const blur = ()=>{
        options.endAll();
        releaseAll();
    };
    const bind = (add)=>{
        const method = add ? 'addEventListener' : 'removeEventListener';
        options.listenTarget[method]('pointerdown', pointerDown);
        options.listenTarget[method]('pointermove', pointerMove);
        options.listenTarget[method]('pointerup', pointerEnd);
        options.listenTarget[method]('pointercancel', pointerEnd);
        options.listenTarget[method]('pointerleave', pointerLeave);
        options.target[method]('lostpointercapture', pointerEnd);
        window[method]('blur', blur);
    };
    bind(true);
    return {
        setEnabled: (value)=>{
            enabled = value;
        },
        release,
        releaseAll,
        dispose: ()=>{
            enabled = false;
            releaseAll();
            bind(false);
        }
    };
};
