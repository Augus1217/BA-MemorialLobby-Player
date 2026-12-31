import { RenderTarget, Renderer, Texture } from 'ogl';
import circleUrl from '../../assets/clickfx/FX_TEX_Circle_01.png?url';
import ringUrl from '../../assets/clickfx/FX_TEX_Grad_Ring3.png?url';
import trailUrl from '../../assets/clickfx/FX_TEX_Trail_03.png?url';
import triangleUrl from '../../assets/clickfx/FX_TEX_Triangle_02_1.png?url';
import { createDemandRenderLoop } from './frame-scheduler.js';
import { destroyRenderTarget, destroyTexture } from './gpu-lifecycle.js';
import { createPointerInputController } from './input-controller.js';
import { createParticleRenderer } from './particle-renderer.js';
import { createPostProcessPipeline } from './post-process.js';
import { loadTextureImage } from './texture-loader.js';
import { createTrailRenderer } from './trail-renderer.js';
import { appendFxGesture, beginFxGesture, clientToWorld, createFxStore, endAllFxGestures, endFxGesture, findAppendingGesture, hasVisibleFx, localToWorld, shiftFxStoreTime, updateFxStore } from './state.js';
const managedTargetStyles = new WeakMap();
const acquireTargetStyle = (target)=>{
    const existing = managedTargetStyles.get(target);
    if (existing) {
        existing.references += 1;
        return;
    }
    const state = {
        references: 1,
        position: target.style.position,
        mixBlendMode: target.style.mixBlendMode,
        restorePosition: getComputedStyle(target).position === 'static'
    };
    managedTargetStyles.set(target, state);
    if (state.restorePosition) target.style.position = 'relative';
    target.style.mixBlendMode = 'screen';
};
const releaseTargetStyle = (target)=>{
    const state = managedTargetStyles.get(target);
    if (!state) return;
    state.references -= 1;
    if (state.references > 0) return;
    if (state.restorePosition) target.style.position = state.position;
    target.style.mixBlendMode = state.mixBlendMode;
    managedTargetStyles.delete(target);
};
const setViewport = (renderer, x, y, width, height)=>{
    renderer.gl.viewport(x, y, width, height);
    Object.assign(renderer.state.viewport, {
        x,
        y,
        width,
        height
    });
};
const clear = (gl, color = [
    0,
    0,
    0,
    0
], depth = false)=>{
    gl.clearColor(...color);
    let bits = gl.COLOR_BUFFER_BIT;
    if (depth) {
        gl.clearDepth(1);
        bits |= gl.DEPTH_BUFFER_BIT;
    }
    gl.clear(bits);
};
export const createRebuiltTouchFx = (options)=>{
    const { target, listenTarget = target, config: initialConfig, autoBindPointer = true, random = Math.random, canvas: suppliedCanvas, store: suppliedStore, manageTargetStyle = true, warnedTextureUrls: suppliedWarnings } = options;
    const config = initialConfig;
    const store = suppliedStore ?? createFxStore();
    const renderer = new Renderer({
        alpha: true,
        antialias: config.scene.camera.allowMsaa,
        dpr: Math.min(window.devicePixelRatio || 1, config.performance.pixelRatioCap),
        premultipliedAlpha: true,
        ...suppliedCanvas ? {
            canvas: suppliedCanvas
        } : {}
    });
    const gl = renderer.gl;
    const canvas = suppliedCanvas ?? gl.canvas;
    const isWebgl2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
    const floatExtension = isWebgl2 ? gl.getExtension('EXT_color_buffer_float') : null;
    const hdrSceneSupported = Boolean(isWebgl2 && floatExtension && config.scene.camera.allowHdr);
    const dimensions = {
        cssWidth: 1,
        cssHeight: 1,
        dpr: renderer.dpr
    };
    const sceneClearColor = [
        0,
        0,
        0,
        0
    ];
    let currentTime = performance.now() * 0.001;
    let disposed = false;
    let contextLost = false;
    let contextLostAt = 0;
    let replacement = null;
    let observer = null;
    let windowResizeFallback = false;
    const imageLoads = [];
    const warnedTextureUrls = suppliedWarnings ?? new Set();
    if (manageTargetStyle) acquireTargetStyle(target);
    Object.assign(canvas.style, {
        position: 'absolute',
        inset: '0',
        width: '100%',
        height: '100%',
        display: 'block',
        pointerEvents: 'none',
        mixBlendMode: 'normal',
        zIndex: '0'
    });
    canvas.className = 'touch-effect-canvas';
    if (canvas.parentElement !== target) target.appendChild(canvas);
    const createTexture = (url, repeat)=>{
        const srgbExtension = isWebgl2 ? null : gl.getExtension('EXT_sRGB');
        const texture = new Texture(gl, {
            format: gl.RGBA,
            internalFormat: isWebgl2 ? gl.SRGB8_ALPHA8 : srgbExtension?.SRGB_ALPHA_EXT ?? gl.RGBA,
            generateMipmaps: false,
            minFilter: gl.LINEAR,
            magFilter: gl.LINEAR,
            wrapS: repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE,
            wrapT: repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE,
            premultiplyAlpha: false
        });
        imageLoads.push(loadTextureImage(url, (image)=>{
            if (disposed || contextLost) return;
            texture.image = image;
            wake();
        }, (failedUrl)=>{
            if (disposed || contextLost || warnedTextureUrls.has(failedUrl)) return;
            warnedTextureUrls.add(failedUrl);
            console.warn(`[blue-archive-touch-effect] Failed to load texture: ${failedUrl}`);
        }));
        return texture;
    };
    const textureById = new Map([
        [
            '2a8df25b3282f244c978282fb93a3dee',
            createTexture(triangleUrl, false)
        ],
        [
            '5530e324b4f43c34bb3cd5a4a1785e5b',
            createTexture(circleUrl, true)
        ],
        [
            '3fafa7cf99bfd8147aa9780956442584',
            createTexture(ringUrl, false)
        ],
        [
            '158243d61dc7a314ca57e3dcbf5663c9',
            createTexture(trailUrl, true)
        ]
    ]);
    const sceneOptions = {
        width: 1,
        height: 1,
        depth: true,
        stencil: false,
        wrapS: gl.CLAMP_TO_EDGE,
        wrapT: gl.CLAMP_TO_EDGE,
        minFilter: gl.LINEAR,
        magFilter: gl.LINEAR,
        format: gl.RGBA,
        type: hdrSceneSupported ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE
    };
    if (hdrSceneSupported) sceneOptions.internalFormat = gl.RGBA16F;
    else if (isWebgl2) sceneOptions.internalFormat = gl.SRGB8_ALPHA8;
    const sceneTarget = new RenderTarget(gl, sceneOptions);
    const postProcess = createPostProcessPipeline(renderer, config, sceneOptions);
    const particleRenderer = createParticleRenderer(renderer, config, textureById, dimensions, ()=>currentTime);
    const trailRenderer = createTrailRenderer(renderer, config, textureById, dimensions);
    const ensureTarget = (renderTarget, width, height)=>{
        width = Math.max(1, Math.floor(width));
        height = Math.max(1, Math.floor(height));
        if (renderTarget.width !== width || renderTarget.height !== height) renderTarget.setSize(width, height);
    };
    const renderScene = ()=>{
        const hierarchyOrder = [
            'MeshTri',
            'ring',
            'Trail',
            'Ring (3)',
            'Ring (4)'
        ];
        const order = hierarchyOrder.map((name, hierarchyIndex)=>({
                name,
                hierarchyIndex,
                renderQueue: name === 'Trail' ? config.scene.trail.material.renderQueue : config.scene.particles.find((system)=>system.name === name)?.renderer.material?.renderQueue ?? 0
            })).sort((left, right)=>left.renderQueue - right.renderQueue || left.hierarchyIndex - right.hierarchyIndex);
        for (const entry of order){
            if (entry.name === 'Trail') store.gestures.forEach(trailRenderer.render);
            else store.gestures.forEach((gesture)=>{
                const system = gesture.particleSystems.find((candidate)=>candidate.data.name === entry.name);
                if (system) particleRenderer.render(gesture, system);
            });
        }
    };
    const drawFrame = ()=>{
        updateFxStore(store, config, currentTime, random);
        const aliveIds = new Set(store.gestures.map((gesture)=>gesture.id));
        trailRenderer.sweep(aliveIds);
        const deviceWidth = Math.max(1, Math.round(dimensions.cssWidth * dimensions.dpr));
        const deviceHeight = Math.max(1, Math.round(dimensions.cssHeight * dimensions.dpr));
        ensureTarget(sceneTarget, deviceWidth, deviceHeight);
        renderer.bindFramebuffer(sceneTarget);
        setViewport(renderer, 0, 0, deviceWidth, deviceHeight);
        clear(gl, sceneClearColor, true);
        renderScene();
        postProcess.render(sceneTarget, deviceWidth, deviceHeight);
        return hasVisibleFx(store);
    };
    let manualMode = false;
    let manualClockSec = performance.now() * 0.001;
    const renderLoop = createDemandRenderLoop({
        getMaxFps: ()=>manualMode ? 0 : config.performance.maxFps,
        draw: (time)=>{
            if (disposed) return false;
            currentTime = time * 0.001;
            return drawFrame();
        }
    });
    const wake = ()=>{
        if (!manualMode) renderLoop.wake();
    };
    const resize = ()=>{
        if (replacement) {
            replacement.resize();
            return;
        }
        if (disposed) return;
        const rect = target.getBoundingClientRect();
        dimensions.cssWidth = Math.max(1, rect.width);
        dimensions.cssHeight = Math.max(1, rect.height);
        dimensions.dpr = Math.min(window.devicePixelRatio || 1, config.performance.pixelRatioCap);
        renderer.dpr = dimensions.dpr;
        renderer.setSize(dimensions.cssWidth, dimensions.cssHeight);
        wake();
    };
    const now = ()=>manualMode ? manualClockSec : performance.now() * 0.001;
    const runtimeTime = (timeSeconds)=>timeSeconds ?? now();
    const triggerClickAtLocal = (x, y, timeSeconds)=>{
        if (replacement) {
            replacement.triggerClickAtLocal(x, y, timeSeconds);
            return;
        }
        if (disposed || contextLost) return;
        currentTime = runtimeTime(timeSeconds);
        const world = localToWorld(x, y, dimensions.cssWidth, dimensions.cssHeight, config.scene.camera.orthographicSize);
        beginFxGesture(store, config, currentTime, null, world.x, world.y, random);
        wake();
    };
    const beginGestureAtLocal = (pointerId, x, y, timeSeconds)=>{
        if (replacement) {
            replacement.beginGestureAtLocal(pointerId, x, y, timeSeconds);
            return;
        }
        if (disposed || contextLost) return;
        if (findAppendingGesture(store, pointerId)) endFxGesture(store, pointerId);
        currentTime = runtimeTime(timeSeconds);
        const world = localToWorld(x, y, dimensions.cssWidth, dimensions.cssHeight, config.scene.camera.orthographicSize);
        beginFxGesture(store, config, currentTime, pointerId, world.x, world.y, random);
        wake();
    };
    const appendGestureAtLocal = (pointerId, x, y, timeSeconds)=>{
        if (replacement) return replacement.appendGestureAtLocal(pointerId, x, y, timeSeconds);
        if (disposed || contextLost) return false;
        currentTime = runtimeTime(timeSeconds);
        const world = localToWorld(x, y, dimensions.cssWidth, dimensions.cssHeight, config.scene.camera.orthographicSize);
        const appended = appendFxGesture(store, config, currentTime, pointerId, world.x, world.y, random);
        if (appended) wake();
        return appended;
    };
    const beginGestureAtClient = (pointerId, clientX, clientY, timeSeconds)=>{
        if (disposed || contextLost) return;
        const rect = target.getBoundingClientRect();
        if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return;
        const world = clientToWorld(clientX, clientY, rect, config.scene.camera.orthographicSize);
        currentTime = runtimeTime(timeSeconds);
        beginFxGesture(store, config, currentTime, pointerId, world.x, world.y, random);
        wake();
    };
    const appendGestureAtClient = (pointerId, clientX, clientY, timeSeconds)=>{
        if (disposed || contextLost) return false;
        const rect = target.getBoundingClientRect();
        if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return false;
        const world = clientToWorld(clientX, clientY, rect, config.scene.camera.orthographicSize);
        currentTime = runtimeTime(timeSeconds);
        const appended = appendFxGesture(store, config, currentTime, pointerId, world.x, world.y, random);
        if (appended) wake();
        return appended;
    };
    let input = null;
    const endGesture = (pointerId)=>{
        if (replacement) {
            replacement.endGesture(pointerId);
            return;
        }
        if (disposed) return;
        endFxGesture(store, pointerId);
        input?.release(pointerId);
        wake();
    };
    const endAllGestures = ()=>{
        if (replacement) {
            replacement.endAllGestures();
            return;
        }
        if (disposed) return;
        endAllFxGestures(store);
        input?.releaseAll();
        wake();
    };
    if (autoBindPointer) input = createPointerInputController({
        target,
        listenTarget,
        getPointerCapture: ()=>config.input.pointerCapture,
        now,
        begin: (pointerId, clientX, clientY, time)=>{
            beginGestureAtClient(pointerId, clientX, clientY, time);
            return Boolean(findAppendingGesture(store, pointerId));
        },
        move: appendGestureAtClient,
        end: (pointerId)=>{
            endFxGesture(store, pointerId);
            wake();
        },
        endAll: ()=>{
            endAllFxGestures(store);
            wake();
        }
    });
    if (typeof ResizeObserver !== 'undefined') {
        observer = new ResizeObserver(resize);
        observer.observe(target);
    } else {
        windowResizeFallback = true;
        window.addEventListener('resize', resize);
    }
    const stopHostBindings = ()=>{
        input?.dispose();
        input = null;
        observer?.disconnect();
        observer = null;
        if (windowResizeFallback) {
            window.removeEventListener('resize', resize);
            windowResizeFallback = false;
        }
    };
    const contextLostHandler = (event)=>{
        if (disposed || contextLost) return;
        event.preventDefault();
        contextLost = true;
        contextLostAt = now();
        endAllFxGestures(store);
        input?.releaseAll();
        input?.setEnabled(false);
        renderLoop.suspend();
    };
    const contextRestoredHandler = ()=>{
        if (disposed || !contextLost) return;
        const pausedFor = Math.max(0, now() - contextLostAt);
        shiftFxStoreTime(store, pausedFor);
        imageLoads.forEach((load)=>load.cancel());
        renderLoop.dispose();
        stopHostBindings();
        canvas.removeEventListener('webglcontextlost', contextLostHandler);
        canvas.removeEventListener('webglcontextrestored', contextRestoredHandler);
        contextLost = false;
        replacement = createRebuiltTouchFx({
            target,
            listenTarget,
            config,
            autoBindPointer,
            random,
            canvas,
            store,
            manageTargetStyle: false,
            warnedTextureUrls
        });
    };
    canvas.addEventListener('webglcontextlost', contextLostHandler);
    canvas.addEventListener('webglcontextrestored', contextRestoredHandler);
    const updateConfig = ()=>{
        if (replacement) {
            replacement.updateConfig();
            return;
        }
        if (disposed || contextLost) return;
        const previousDpr = dimensions.dpr;
        store.gestures.forEach((gesture)=>gesture.particleSystems.forEach((system)=>{
                const updated = config.scene.particles.find((candidate)=>candidate.id === system.data.id);
                if (updated) system.data = updated;
                if (system.particles.length > system.data.main.maxParticles) system.particles.length = system.data.main.maxParticles;
            }));
        const nextDpr = Math.min(window.devicePixelRatio || 1, config.performance.pixelRatioCap);
        if (nextDpr !== previousDpr) resize();
        else wake();
    };
    const dispose = ()=>{
        if (disposed) return;
        disposed = true;
        if (replacement) {
            replacement.dispose();
            replacement = null;
            if (manageTargetStyle) releaseTargetStyle(target);
            return;
        }
        renderLoop.dispose();
        imageLoads.forEach((load)=>load.cancel());
        stopHostBindings();
        canvas.removeEventListener('webglcontextlost', contextLostHandler);
        canvas.removeEventListener('webglcontextrestored', contextRestoredHandler);
        endAllFxGestures(store);
        if (!contextLost) {
            particleRenderer.dispose();
            trailRenderer.dispose();
            textureById.forEach((texture)=>destroyTexture(gl, texture));
            destroyRenderTarget(gl, sceneTarget);
            postProcess.dispose();
        }
        if (canvas.parentElement === target) target.removeChild(canvas);
        if (manageTargetStyle) releaseTargetStyle(target);
    };
    resize();
    return {
        canvas,
        triggerClickAtLocal,
        beginGestureAtLocal,
        appendGestureAtLocal,
        endGesture,
        endAllGestures,
        updateConfig,
        resize,
        dispose,
        setManualMode (value) {
            if (value && !manualMode) manualClockSec = performance.now() * 0.001;
            manualMode = value;
            if (manualMode) renderLoop.suspend();
            else renderLoop.resume();
        },
        stepManual (timeSeconds) {
            if (disposed || contextLost) return;
            manualClockSec = timeSeconds;
            currentTime = timeSeconds;
            return drawFrame();
        }
    };
};
