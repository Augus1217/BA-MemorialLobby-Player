export const pointerEventTimeSeconds = (event, fallback)=>Number.isFinite(event.timeStamp) && event.timeStamp > 0 ? event.timeStamp * 0.001 : fallback();
export const coalescedPointerEvents = (event)=>{
    const entries = event.getCoalescedEvents?.() ?? [];
    return entries.length ? entries : [
        event
    ];
};
