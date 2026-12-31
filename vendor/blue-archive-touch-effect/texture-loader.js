export const loadTextureImage = (url, onLoad, onError)=>{
    const image = new Image();
    let active = true;
    image.onload = ()=>{
        if (active) onLoad(image);
    };
    image.onerror = ()=>{
        if (active) onError(url);
    };
    image.src = url;
    return {
        cancel: ()=>{
            active = false;
            image.onload = null;
            image.onerror = null;
        }
    };
};
