export const createFrameSchedule = ()=>({
        lastRenderedAt: null
    });
export const resetFrameSchedule = (schedule)=>{
    schedule.lastRenderedAt = null;
};
export const shouldRenderFrame = (schedule, maxFps, timestamp)=>{
    if (maxFps === 'display' || schedule.lastRenderedAt === null) {
        schedule.lastRenderedAt = timestamp;
        return true;
    }
    const interval = 1000 / maxFps;
    const elapsed = timestamp - schedule.lastRenderedAt;
    if (elapsed + 0.01 < interval) return false;
    schedule.lastRenderedAt = timestamp - elapsed % interval;
    return true;
};
export const createDemandRenderLoop = ({ draw, getMaxFps, requestFrame = requestAnimationFrame, cancelFrame = cancelAnimationFrame })=>{
    const schedule = createFrameSchedule();
    let frame = 0;
    let running = false;
    let suspended = false;
    let disposed = false;
    const tick = (timestamp)=>{
        frame = 0;
        if (disposed || suspended) {
            running = false;
            return;
        }
        if (!shouldRenderFrame(schedule, getMaxFps(), timestamp)) {
            frame = requestFrame(tick);
            return;
        }
        if (draw(timestamp)) frame = requestFrame(tick);
        else running = false;
    };
    const wake = ()=>{
        if (disposed || suspended || running) return;
        running = true;
        resetFrameSchedule(schedule);
        frame = requestFrame(tick);
    };
    const suspend = ()=>{
        suspended = true;
        if (frame) cancelFrame(frame);
        frame = 0;
        running = false;
    };
    const resume = ()=>{
        if (disposed) return;
        suspended = false;
        wake();
    };
    const dispose = ()=>{
        disposed = true;
        suspend();
    };
    return {
        wake,
        suspend,
        resume,
        dispose,
        isRunning: ()=>running
    };
};
