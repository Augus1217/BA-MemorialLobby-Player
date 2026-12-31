import { unityFxSceneSnapshot } from './config.js';
export const geometryFromUnityMesh = (mesh)=>({
        position: new Float32Array(mesh.positions),
        uv: new Float32Array(mesh.uv),
        normal: new Float32Array(mesh.normals),
        tangent: new Float32Array(mesh.tangents),
        index: mesh.positions.length / 3 > 65535 ? new Uint32Array(mesh.indices) : new Uint16Array(mesh.indices)
    });
export const unityMeshById = (id)=>{
    const mesh = unityFxSceneSnapshot.meshes.find((candidate)=>candidate.id === id);
    if (!mesh) throw new Error(`Unity mesh ${id} is missing from the exported scene closure`);
    return geometryFromUnityMesh(mesh);
};
export const unityMeshFrontFace = (id)=>{
    const mesh = unityMeshById(id);
    let signedArea = 0;
    for(let index = 0; index < mesh.index.length; index += 3){
        const a = mesh.index[index] * 3;
        const b = mesh.index[index + 1] * 3;
        const c = mesh.index[index + 2] * 3;
        signedArea += (mesh.position[b] - mesh.position[a]) * (mesh.position[c + 1] - mesh.position[a + 1]) - (mesh.position[b + 1] - mesh.position[a + 1]) * (mesh.position[c] - mesh.position[a]);
    }
    return signedArea < 0 ? 'cw' : 'ccw';
};
