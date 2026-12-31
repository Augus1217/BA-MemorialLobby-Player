export const destroyTexture = (gl, texture)=>{
    if (texture?.texture) gl.deleteTexture(texture.texture);
};
export const destroyRenderTarget = (gl, target)=>{
    if (!target) return;
    target.textures.forEach((texture)=>destroyTexture(gl, texture));
    destroyTexture(gl, target.depthTexture);
    if (target.depthBuffer) gl.deleteRenderbuffer(target.depthBuffer);
    if (target.stencilBuffer) gl.deleteRenderbuffer(target.stencilBuffer);
    if (target.depthStencilBuffer) gl.deleteRenderbuffer(target.depthStencilBuffer);
    if (target.buffer) gl.deleteFramebuffer(target.buffer);
};
