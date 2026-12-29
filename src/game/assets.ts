// Every model and picture the game loads. The files themselves live in `public/`, inside the
// repository, so a copy of the repository runs anywhere with nothing to upload or configure.
// When a file's contents change, bump its `?v=` so browsers do not keep showing the old one.
const file = (path: string, version = 1) => ({ url: `${path}?v=${version}` });

export const titleModel = file("/models/title_screen.glb");
export const titleLogo = file("/title/elise_quest_title.webp");

export const eliseModel = file("/models/elise_v2.glb"); // pajamas
export const eliseSwimsuitModel = file("/models/elise_v2_b.glb");
export const eliseCasualModel = file("/models/elise_v2_c.glb");
export const cashierModel = file("/models/cashier.glb");

export const bedroomModel = file("/models/bedroom.glb");
export const livingRoomModel = file("/models/living_room.glb");
export const washroomModel = file("/models/washroom.glb");
export const storeModel = file("/models/store.glb");

// Cutscenes
export const fridgeSceneModel = file("/models/fridge_scene.glb");
export const closetSceneModel = file("/models/closet_scene.glb");

export const outfitPajamas = file("/outfits/outfit_pajamas.webp");
export const outfitSwimsuit = file("/outfits/outfit_swimsuit.webp");
export const outfitCasual = file("/outfits/outfit_casual.webp");
