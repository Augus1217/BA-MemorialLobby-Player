// 由上游 fullscreen.vert 轉出（勿手改；重跑 scripts/vendor_touch_effect.mjs）
export default "precision highp float;\nattribute vec2 position;\nattribute vec2 uv;\nvarying vec2 vUv;\nvoid main() {\n  vUv = uv;\n  gl_Position = vec4(position, 0.0, 1.0);\n}\n";
